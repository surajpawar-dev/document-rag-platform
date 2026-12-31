"""Builds the evaluation PDFs from the .txt files next to this script.

Usage: python3 eval/documents/make_documents.py

Uses only the standard library. Each .txt becomes a .pdf with the same name, wrapped at
90 characters and split into pages, so the processing service chunks it like a real file.
"""

import pathlib
import textwrap

LINES_PER_PAGE = 46
WRAP = 90


def escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def pages_for(text: str) -> list[list[str]]:
    lines: list[str] = []
    for paragraph in text.splitlines():
        lines.extend(textwrap.wrap(paragraph, WRAP, break_on_hyphens=False) or [""])
    return [lines[i : i + LINES_PER_PAGE] for i in range(0, len(lines), LINES_PER_PAGE)] or [[]]


def build_pdf(pages: list[list[str]]) -> bytes:
    objects: list[str] = []
    page_ids = []
    font_id = 3
    objects.append("<< /Type /Catalog /Pages 2 0 R >>")
    objects.append("")  # pages, filled in below
    objects.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    for page in pages:
        stream = "BT /F1 11 Tf 50 760 Td 15 TL\n"
        stream += "".join(f"({escape(line)}) Tj T*\n" for line in page)
        stream += "ET"
        objects.append(f"<< /Length {len(stream.encode('latin-1'))} >>\nstream\n{stream}\nendstream")
        content_id = len(objects)
        objects.append(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Contents {content_id} 0 R /Resources << /Font << /F1 {font_id} 0 R >> >> >>"
        )
        page_ids.append(len(objects))
    kids = " ".join(f"{i} 0 R" for i in page_ids)
    objects[1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>"

    out = "%PDF-1.4\n"
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out.encode("latin-1")))
        out += f"{number} 0 obj\n{body}\nendobj\n"
    xref = len(out.encode("latin-1"))
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"
    out += "".join(f"{offset:010d} 00000 n \n" for offset in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n"
    return out.encode("latin-1")


def main() -> None:
    folder = pathlib.Path(__file__).resolve().parent
    for source in sorted(folder.glob("*.txt")):
        target = source.with_suffix(".pdf")
        target.write_bytes(build_pdf(pages_for(source.read_text(encoding="utf-8"))))
        print(f"wrote {target.name}")


if __name__ == "__main__":
    main()
