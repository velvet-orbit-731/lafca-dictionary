#!/usr/bin/env python3
"""文法書のMarkdownから、外部依存のない一枚のHTMLを組み立てる。

管理元は同じフォルダーの「ラフカ語文法書.md」。生成物は ../grammar/index.html。
"""
from pathlib import Path
import argparse
import base64
import html
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SOURCE = "ラフカ語文法書.md"
OUTPUT = "../grammar/index.html"
# ラフカ文字のフォント。太字には太字の字形を使う。
FONTS = {
    "/*__FONT__*/": ROOT / "辞書" / "LafcaGeometric-Regular.woff2",
    "/*__FONT_BOLD__*/": ROOT / "辞書" / "LafcaGeometric-Bold.woff2",
}
LETTER_TABLE = "<!-- 文字表 -->"
SHORT_CELL = 8
NUMBER = re.compile(r"(\d{1,2}(?:\.\d{1,2}){0,2})\.? ")
SOURCES = {
    "辞": "ウェブラフカ語辞書の用例、構文の注記",
    "り": "ザスロン文（りんご文）ラフカ語訳",
    "会": "語源解説と会話用例",
    "報": "スポーツニュース ラフカ語訳",
    "パ": "ラフカ語パングラム",
    "文": "従来の「ラフカ語文法」の例文",
}


def slug(heading):
    """GitHub がMarkdownの見出しに付けるアンカーと同じ形にする。"""
    return re.sub(r"[^\w\- ]", "", heading.strip().lower()).replace(" ", "-")


def headings(text):
    """見出しを (階層, 見出し, 節番号, アンカー) の一覧にする。"""
    out = []
    for match in re.finditer(r"^(#{1,4}) (.+)$", text, re.M):
        title = match.group(2).strip()
        number = NUMBER.match(title)
        out.append((len(match.group(1)), title, number.group(1) if number else "", slug(title)))
    return out


def section_ids(text):
    return {number: anchor for _, _, number, anchor in headings(text) if number}


def references(text):
    """本文が参照している節番号。見出し自身と目次は除く。"""
    body = re.sub(r"^#{1,6} .*$", "", text, flags=re.M)
    body = re.sub(r"\[[^\]]*\]\([^)]*\)", "", body)
    found = set(re.findall(r"(?<![\d.])(\d{1,2}(?:\.\d{1,2}){1,2})(?![\d.])", body))
    found |= set(re.findall(r"(?<!\d)(\d{1,2})章", body))
    return found


def inline(text, ids, example=False):
    """行内の書式をHTMLにする。節番号は、その節へのリンクにする。"""
    links = []

    def keep(match):
        links.append(match)
        return "\x00" + "".join(chr(0xE000 + int(d)) for d in str(len(links) - 1)) + "\x00"

    text = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", keep, text)
    text = html.escape(text, quote=False)
    tag = '<span class="lf">\\1</span>' if example else "<strong>\\1</strong>"
    text = re.sub(r"\*\*(.+?)\*\*", tag, text)

    def section(match):
        anchor = ids.get(match.group(1))
        return f'<a class="xref" href="#{anchor}">{match.group(1)}</a>' if anchor else match.group(0)

    def chapter(match):
        anchor = ids.get(match.group(1))
        return f'<a class="xref" href="#{anchor}">{match.group(0)}</a>' if anchor else match.group(0)

    text = re.sub(r"(?<![\d.])(\d{1,2}(?:\.\d{1,2}){1,2})(?![\d.])", section, text)
    text = re.sub(r"(?<![\d.>])(\d{1,2})章", chapter, text)

    def source(match):
        title = SOURCES.get(match.group(1)[0], "")
        return f'<span class="src" title="{html.escape(title)}">〔{match.group(1)}〕</span>'

    text = re.sub(r"〔([^〕]+)〕", source, text)

    def restore(match):
        link = links[int("".join(str(ord(c) - 0xE000) for c in match.group(1)))]
        label, href = html.escape(link.group(1), quote=False), html.escape(link.group(2))
        return f'<a href="{href}">{label}</a>'

    return re.sub("\x00([-]+)\x00", restore, text)


def cells(line):
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def table(lines, ids, letters):
    head, rows = cells(lines[0]), [cells(line) for line in lines[2:]]
    if letters:
        head.insert(1, "ラフカ文字")
        for row in rows:
            row.insert(1, f'<span class="glyph">{html.escape(row[0])}</span>')
    out = ['<div class="table-wrap"><table>', "<thead><tr>"]
    out += [f"<th>{inline(cell, ids)}</th>" for cell in head]
    out.append("</tr></thead><tbody>")
    for row in rows:
        out.append("<tr>")
        for index, cell in enumerate(row):
            glyph = letters and index == 1
            # 短い欄は、狭い画面でも途中で折り返さない。
            short = ' class="short"' if glyph or len(cell.replace("*", "")) <= SHORT_CELL else ""
            out.append(f"<td{short}>{cell if glyph else inline(cell, ids)}</td>")
        out.append("</tr>")
    out.append("</tbody></table></div>")
    return "".join(out)


def example(lines, ids):
    """引用枠は例文の枠。行末の \\ までがラフカ語、その後ろが訳。"""
    text = "\n".join(line[1:].strip() for line in lines)
    parts = [part.strip() for part in text.split("\\\n")]
    out = ['<div class="ex">', f'<p class="ex-l">{inline(parts[0], ids, example=True)}</p>']
    out += [f'<p class="ex-j">{inline(part, ids)}</p>' for part in parts[1:] if part]
    out.append("</div>")
    return "".join(out)


def bullets(lines, ids):
    out, depth = [], -1
    for line in lines:
        level = (len(line) - len(line.lstrip(" "))) // 2
        while depth < level:
            out.append("<ul>")
            depth += 1
        while depth > level:
            out.append("</ul>")
            depth -= 1
        out.append(f"<li>{inline(line.strip()[2:], ids)}</li>")
    out.append("</ul>" * (depth + 1))
    return "".join(out)


def convert(text):
    """Markdownの本文をHTMLにする。使う書式は、文法書で使っているものに限る。"""
    ids = section_ids(text)
    lines = text.split("\n")
    out, index, letters, skip = [], 0, False, False
    while index < len(lines):
        line = lines[index]
        if not line.strip():
            index += 1
            continue
        if line.startswith("#"):
            level, title = len(line) - len(line.lstrip("#")), line.lstrip("#").strip()
            skip = title == "目次"  # ページでは横の目次を使う
            if not skip:
                out.append(f'<h{level} id="{slug(title)}">{html.escape(title, quote=False)}</h{level}>')
            index += 1
            continue
        block = [line]
        if line.strip() == LETTER_TABLE:
            letters, kind = True, "mark"
        elif line.startswith("|"):
            kind = "table"
        elif line.startswith(">"):
            kind = "example"
        elif line.lstrip().startswith("- "):
            kind = "list"
        else:
            kind = "text"
        start = {"table": "|", "example": ">"}.get(kind)
        while kind in ("table", "example", "list") and index + 1 < len(lines):
            following = lines[index + 1]
            if not (following.startswith(start) if start else following.lstrip().startswith("- ")):
                break
            block.append(following)
            index += 1
        index += 1
        if skip or kind == "mark":
            continue
        if kind == "table":
            out.append(table(block, ids, letters))
            letters = False
        elif kind == "example":
            out.append(example(block, ids))
        elif kind == "list":
            out.append(bullets(block, ids))
        else:
            out.append(f"<p>{inline(line, ids)}</p>")
    return "\n".join(out)


def contents(text):
    """横に置く目次。章ごとに折りたたむ。"""
    out, chapter_open, depth = [], False, 2

    def close():
        nonlocal depth
        out.append("</ul>" * (depth - 2))
        depth = 2
        out.append("</details>")

    for level, title, _, anchor in headings(text):
        if level == 1 or title == "目次":
            continue
        link = f'<a href="#{anchor}">{html.escape(title, quote=False)}</a>'
        if level == 2:
            if chapter_open:
                close()
            out.append(f'<details class="chapter"><summary>{link}</summary>')
            chapter_open = True
            continue
        while depth < level:
            out.append("<ul>")
            depth += 1
        while depth > level:
            out.append("</ul>")
            depth -= 1
        out.append(f"<li>{link}</li>")
    if chapter_open:
        close()
    return "".join(out)


def artifacts():
    text = (HERE / SOURCE).read_text(encoding="utf-8")
    title = next(title for level, title, _, _ in headings(text) if level == 1)
    page = (HERE / "shell.html").read_text(encoding="utf-8")
    page = page.replace("/*__STYLE__*/", (HERE / "style.css").read_text(encoding="utf-8"))
    for placeholder, path in FONTS.items():
        page = page.replace(placeholder, base64.b64encode(path.read_bytes()).decode())
    page = page.replace("/*__APP__*/", (HERE / "app.js").read_text(encoding="utf-8"))
    page = page.replace("<!--__TITLE__-->", html.escape(title, quote=False))
    page = page.replace("<!--__CONTENTS__-->", contents(text))
    page = page.replace("<!--__BODY__-->", convert(text))
    return {OUTPUT: page}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="書き込まずに生成物の同期を検査する")
    args = parser.parse_args()
    for name, content in artifacts().items():
        path = HERE / name
        if args.check:
            if not path.exists() or path.read_text(encoding="utf-8") != content:
                raise SystemExit(name + " が未更新です。build.py を実行してください。")
        else:
            path.parent.mkdir(exist_ok=True)
            path.write_text(content, encoding="utf-8")
    print("文法書HTML " + ("同期確認済み" if args.check else "生成済み"))


if __name__ == "__main__":
    main()
