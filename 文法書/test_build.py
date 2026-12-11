"""文法書の変換と、原稿の整合の検査。"""
import re
import unittest

import build

TEXT = (build.HERE / build.SOURCE).read_text(encoding="utf-8")
IDS = {"5.11": "511-目的語の格", "7": "7-前置詞"}


class ConvertTest(unittest.TestCase):
    def test_slug_matches_github_anchor(self):
        self.assertEqual(build.slug("5.11 目的語の格"), "511-目的語の格")
        self.assertEqual(build.slug("6.2.1 ša（未来）"), "621-ša未来")
        self.assertEqual(build.slug("付録1 構文と目的語の格の早見表"), "付録1-構文と目的語の格の早見表")

    def test_inline_links_section_numbers(self):
        out = build.inline("目的語の格（5.11）と7章を見よ。", IDS)
        self.assertIn('<a class="xref" href="#511-目的語の格">5.11</a>', out)
        self.assertIn('<a class="xref" href="#7-前置詞">7章</a>', out)
        self.assertEqual(build.inline("9.99 は節ではない。", IDS), "9.99 は節ではない。")

    def test_inline_keeps_links_and_escapes(self):
        out = build.inline("**a < b** は[辞書](https://example.org/1.2)にある。", IDS)
        self.assertIn("<strong>a &lt; b</strong>", out)
        self.assertIn('<a href="https://example.org/1.2">辞書</a>', out)

    def test_example_block(self):
        out = build.example(["> **As gessas arar.**\\", "> 私はりんごを食べる。〔り0〕"], IDS)
        self.assertIn('<p class="ex-l"><span class="lf">As gessas arar.</span></p>', out)
        self.assertIn('<p class="ex-j">私はりんごを食べる。', out)
        self.assertIn('title="ザスロン文（りんご文）ラフカ語訳">〔り0〕</span>', out)

    def test_letter_table_gets_script_column(self):
        out = build.table(["| 文字 | 音 |", "|---|---|", "| a | /a/ |"], IDS, True)
        self.assertIn("<th>文字</th><th>ラフカ文字</th><th>音</th>", out)
        self.assertIn('<span class="glyph">a</span>', out)

    def test_nested_list(self):
        out = build.bullets(["- 上", "  - 下", "- 次"], IDS)
        self.assertEqual(out, "<ul><li>上</li><ul><li>下</li></ul><li>次</li></ul>")


class SourceTest(unittest.TestCase):
    def test_references_point_to_existing_sections(self):
        missing = sorted(build.references(TEXT) - set(build.section_ids(TEXT)))
        self.assertEqual(missing, [])

    def test_section_numbers_are_unique_and_in_order(self):
        numbers = [number for _, _, number, _ in build.headings(TEXT) if number]
        self.assertEqual(len(numbers), len(set(numbers)))
        last = {}
        for number in numbers:
            parent, _, own = number.rpartition(".")
            expected = last.get(parent, 0) + 1
            self.assertEqual(int(own), expected, number)
            last[parent] = int(own)

    def test_anchors_are_unique(self):
        anchors = [anchor for _, _, _, anchor in build.headings(TEXT)]
        self.assertEqual(len(anchors), len(set(anchors)))

    def test_contents_list_matches_headings(self):
        listed = re.findall(r"^ *- \[([^\]]+)\]\(#([^)]+)\)$", TEXT, re.M)
        start = next(i for i, (_, title, _, _) in enumerate(build.headings(TEXT)) if title == "目次")
        expected = [
            (title, anchor)
            for level, title, _, anchor in build.headings(TEXT)[start + 1 :]
            if level in (2, 3)
        ]
        self.assertEqual(listed, expected)

    def test_describes_the_modern_language_only(self):
        # 現代語の文法だけを書く。ほかの言語との比較や語形の成り立ちは載せない。
        for word in ("アルディア語", "祖語", "再建形"):
            self.assertNotIn(word, TEXT)
        self.assertIsNone(re.search(r"(?<!\*)\*[a-zäöüšžč]", TEXT))

    def test_does_not_explain_the_dictionary(self):
        # 辞書やページの見方・使い方は文法ではないので載せない。
        for word in ("辞書の見出し", "語形表", "辞書で確認", "構文の型", "ラフカ文字で表示", "用語集"):
            self.assertNotIn(word, TEXT)

    def test_letter_table_lists_both_cases(self):
        # 文字の表には大文字と小文字を載せる。k だけは小文字しかない。
        table = TEXT.split(build.LETTER_TABLE, 1)[1].split("\n\n", 2)[1]
        letters = [build.cells(line)[0] for line in table.splitlines()[2:]]
        self.assertEqual(len(letters), 30)
        for letter in letters:
            if letter == "k":
                continue
            upper, lower = letter.split(" ")
            self.assertEqual(upper, lower.upper())
            self.assertNotEqual(upper, lower)

    def test_does_not_blur_the_scope_of_rules(self):
        # 規則の及ぶ範囲は、当てはまるものをすべて挙げるか、条件で述べる。
        for word in ("など", "といった", "次のような"):
            self.assertNotIn(word, TEXT)


class PageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.page = build.artifacts()[build.OUTPUT]

    def test_internal_links_resolve(self):
        ids = set(re.findall(r' id="([^"]+)"', self.page))
        links = set(re.findall(r'href="#([^"]+)"', self.page))
        self.assertEqual(sorted(links - ids), [])

    def test_page_is_self_contained(self):
        self.assertNotIn("__", re.sub(r"base64,[A-Za-z0-9+/=]+", "", self.page.split("<script>")[0]))
        self.assertIsNone(re.search(r'(?:src|href)="(?!#|\.\./"|https://)', self.page))
        self.assertIsNone(re.search(r"<(?:script|link|img)[^>]+(?:src|href)=", self.page))

    def test_page_does_not_link_to_the_source(self):
        # 原稿のMarkdownやリポジトリへのリンクを、ページに置かない。
        for word in ("Markdown版", "github.com", ".md\""):
            self.assertNotIn(word, self.page)

    def test_lafca_font_has_regular_and_bold_faces(self):
        # 太字のラフカ文字には太字の字形を使う。標準の字形だけを埋め込むと、機械的に太らせた字になる。
        faces = re.findall(r"@font-face \{[^}]*\}", self.page)
        self.assertEqual(
            [re.search(r"font-weight: (\d+);", face).group(1) for face in faces], ["400", "700"]
        )
        sources = [re.search(r"base64,([A-Za-z0-9+/=]+)", face).group(1) for face in faces]
        self.assertEqual(len(set(sources)), 2)

    def test_no_markdown_left_in_body(self):
        body = self.page.split('<main id="top" class="book">')[1].split("</main>")[0]
        self.assertNotIn("**", body)
        self.assertIsNone(re.search(r"^(?:#|\||>|- )", body, re.M))


if __name__ == "__main__":
    unittest.main()
