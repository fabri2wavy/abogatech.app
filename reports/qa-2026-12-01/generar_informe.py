from __future__ import annotations

from dataclasses import dataclass
import html
from pathlib import Path
import zlib
from PIL import ImageFont


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output" / "pdf" / "ABOGATECH-Informe-Revisiones-y-Cumplimiento-2026-12-02.pdf"
OUT.parent.mkdir(parents=True, exist_ok=True)

PAGE_W = 595.28
PAGE_H = 841.89
MARGIN_L = 42.0
MARGIN_R = 42.0
MARGIN_T = 42.0
MARGIN_B = 46.0
CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R

FONT_REG = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 100)
FONT_BOLD = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 100)


def safe_cp1252(text: str) -> str:
    cleaned = (
        text.replace("\u2265", ">=")
        .replace("\u2264", "<=")
        .replace("\u2192", "->")
        .replace("\u2014", "-")
        .replace("\u2013", "-")
    )
    cleaned.encode("cp1252")
    return cleaned


def pdf_escape(text: str) -> str:
    raw = safe_cp1252(text).encode("cp1252")
    out: list[str] = []
    for b in raw:
        if b in (40, 41, 92):
            out.append("\\" + chr(b))
        elif 32 <= b <= 126:
            out.append(chr(b))
        else:
            out.append(f"\\{b:03o}")
    return "".join(out)


def text_width(text: str, font_id: str, size: float) -> float:
    text = safe_cp1252(text)
    if not text:
        return 0.0
    if font_id == "F3":
        return len(text) * 0.60 * size
    if font_id == "F2":
        return (FONT_BOLD.getlength(text) / 100.0) * size * 1.02
    return (FONT_REG.getlength(text) / 100.0) * size * 1.02


@dataclass
class Run:
    text: str
    font: str = "F1"
    color: tuple[float, float, float] | None = None


def parse_rich_runs(text: str) -> list[Run]:
    text = text.replace("<br/>", "\n").replace("<br>", "\n")
    runs: list[Run] = []
    i = 0
    n = len(text)
    while i < n:
        if text.startswith("<b>", i):
            end = text.find("</b>", i + 3)
            if end != -1:
                runs.append(Run(html.unescape(text[i + 3 : end]), "F2"))
                i = end + 4
                continue
        if text.startswith("<code>", i):
            end = text.find("</code>", i + 6)
            if end != -1:
                runs.append(Run(html.unescape(text[i + 6 : end]), "F3", (0.20, 0.25, 0.33)))
                i = end + 7
                continue
        next_b = text.find("<b>", i)
        next_c = text.find("<code>", i)
        stops = [p for p in (next_b, next_c) if p != -1]
        end = min(stops) if stops else n
        if end == i:
            runs.append(Run(html.unescape(text[i]), "F1"))
            i += 1
        else:
            runs.append(Run(html.unescape(text[i:end]), "F1"))
            i = end
    return runs


def wrap_runs(text: str, max_w: float, size: float) -> list[list[Run]]:
    runs = parse_rich_runs(text)
    lines: list[list[Run]] = [[]]
    cur_w = 0.0

    def split_long_word(word: str, font: str, fsize: float) -> list[str]:
        parts: list[str] = []
        buf = ""
        for ch in word:
            if buf and text_width(buf + ch, font, fsize) > max_w:
                parts.append(buf)
                buf = ch
            else:
                buf += ch
        if buf:
            parts.append(buf)
        return parts

    for run in runs:
        raw_parts = run.text.split("\n")
        for idx, segment in enumerate(raw_parts):
            if idx > 0:
                lines.append([])
                cur_w = 0.0
            tokens = segment.split(" ")
            for t_i, tok in enumerate(tokens):
                piece = tok if t_i == 0 else " " + tok
                if not piece:
                    continue
                rsize = size - 0.6 if run.font == "F3" else size
                pw = text_width(piece, run.font, rsize)
                if cur_w > 0 and cur_w + pw > max_w:
                    lines.append([])
                    cur_w = 0.0
                    piece = tok
                    pw = text_width(piece, run.font, rsize)
                if pw > max_w:
                    for sub in split_long_word(piece.lstrip(" "), run.font, rsize):
                        sw = text_width(sub, run.font, rsize)
                        if cur_w > 0 and cur_w + sw > max_w:
                            lines.append([])
                            cur_w = 0.0
                        lines[-1].append(Run(sub, run.font, run.color))
                        cur_w += sw
                else:
                    if not (cur_w == 0 and piece == " "):
                        lines[-1].append(Run(piece, run.font, run.color))
                        cur_w += pw
    return lines if any(lines) else [[]]


def hex_rgb(hx: str) -> tuple[float, float, float]:
    hx = hx.lstrip("#")
    return (int(hx[0:2], 16) / 255.0, int(hx[2:4], 16) / 255.0, int(hx[4:6], 16) / 255.0)


NAVY = hex_rgb("#0B1530")
SLATE_HDR = hex_rgb("#17334C")
TEXT_MAIN = hex_rgb("#0F172A")
TEXT_MUTED = hex_rgb("#475569")
BORDER = hex_rgb("#CBD5E1")
BORDER_LIGHT = hex_rgb("#E2E8F0")
ZEBRA = hex_rgb("#F8FAFC")
CALLOUT_BG = hex_rgb("#F1F5F9")
WHITE = (1.0, 1.0, 1.0)

BADGE_STYLE = {
    "Cumplido": (hex_rgb("#DCFCE7"), hex_rgb("#166534"), "Cumplido local"),
    "Probado": (hex_rgb("#DCFCE7"), hex_rgb("#166534"), "Probado en vivo"),
    "Aplicado": (hex_rgb("#DCFCE7"), hex_rgb("#166534"), "Código + BD"),
    "Parcial": (hex_rgb("#FEF3C7"), hex_rgb("#92400E"), "Falta E2E vivo"),
    "Pendiente": (hex_rgb("#FEE2E2"), hex_rgb("#991B1B"), "Pendiente"),
    "VerifLocal": (hex_rgb("#E0F2FE"), hex_rgb("#075985"), "Medido local"),
}


class PdfBuilder:
    def __init__(self) -> None:
        self.pages: list[list[str]] = [[]]
        self.y = PAGE_H - MARGIN_T

    def new_page(self) -> None:
        self.pages.append([])
        self.y = PAGE_H - MARGIN_T

    def ensure(self, height: float) -> None:
        if self.y - height < MARGIN_B:
            self.new_page()

    def cmd(self, s: str) -> None:
        self.pages[-1].append(s)

    def rect(
        self,
        x: float,
        y_bottom: float,
        w: float,
        h: float,
        fill: tuple[float, float, float] | None = None,
        stroke: tuple[float, float, float] | None = None,
        lw: float = 0.6,
    ) -> None:
        ops: list[str] = ["q"]
        if fill is not None:
            ops.append(f"{fill[0]:.3f} {fill[1]:.3f} {fill[2]:.3f} rg")
        if stroke is not None:
            ops.append(f"{stroke[0]:.3f} {stroke[1]:.3f} {stroke[2]:.3f} RG {lw:.2f} w")
        op = "B" if (fill is not None and stroke is not None) else ("f" if fill is not None else "S")
        ops.append(f"{x:.2f} {y_bottom:.2f} {w:.2f} {h:.2f} re {op}")
        ops.append("Q")
        self.cmd(" ".join(ops))

    def draw_text(
        self,
        x: float,
        y: float,
        text: str,
        font: str = "F1",
        size: float = 9.5,
        color: tuple[float, float, float] = TEXT_MAIN,
    ) -> None:
        self.cmd(
            f"BT /{font} {size:.2f} Tf {color[0]:.3f} {color[1]:.3f} {color[2]:.3f} rg "
            f"1 0 0 1 {x:.2f} {y:.2f} Tm ({pdf_escape(text)}) Tj ET"
        )

    def draw_rich_lines(
        self,
        x: float,
        y_top: float,
        lines: list[list[Run]],
        size: float = 8.4,
        leading: float = 11.4,
        default_color: tuple[float, float, float] = TEXT_MAIN,
    ) -> None:
        cur_y = y_top - size
        for line in lines:
            cx = x
            for run in line:
                col = run.color or default_color
                rsize = size - 0.6 if run.font == "F3" else size
                self.draw_text(cx, cur_y, run.text, run.font, rsize, col)
                cx += text_width(run.text, run.font, rsize)
            cur_y -= leading

    def para(
        self,
        text: str,
        size: float = 9.1,
        leading: float = 12.6,
        color: tuple[float, float, float] = TEXT_MAIN,
        space_after: float = 6.0,
        indent: float = 0.0,
    ) -> None:
        lines = wrap_runs(text, CONTENT_W - indent, size)
        h = len(lines) * leading
        self.ensure(h + space_after)
        self.draw_rich_lines(MARGIN_L + indent, self.y, lines, size, leading, color)
        self.y -= h + space_after

    def heading(self, title: str, subtitle: str | None = None, level: int = 1) -> None:
        if level == 1:
            sub_lines = wrap_runs(subtitle, CONTENT_W, 8.6) if subtitle else []
            need = 22 + (len(sub_lines) * 11.6 if sub_lines else 0) + 18
            self.ensure(need)
            self.y -= 4
            self.draw_text(MARGIN_L, self.y - 13, title, "F2", 13.2, NAVY)
            self.y -= 19
            self.rect(MARGIN_L, self.y, CONTENT_W, 1.2, fill=BORDER_LIGHT)
            self.y -= 6
            if sub_lines:
                self.draw_rich_lines(MARGIN_L, self.y, sub_lines, 8.6, 11.6, TEXT_MUTED)
                self.y -= len(sub_lines) * 11.6 + 4
        else:
            self.ensure(26)
            self.y -= 4
            self.draw_text(MARGIN_L, self.y - 10, title, "F2", 10.0, SLATE_HDR)
            self.y -= 16

    def callout(self, items: list[str], title: str | None = None) -> None:
        pad_x = 12.0
        pad_y = 8.5
        inner_w = CONTENT_W - 2 * pad_x
        blocks: list[list[list[Run]]] = []
        h = pad_y * 2
        if title:
            h += 14
        for idx, it in enumerate(items):
            ls = wrap_runs(it, inner_w, 8.2)
            blocks.append(ls)
            h += len(ls) * 11.0 + (3 if idx < len(items) - 1 else 0)
        self.ensure(h + 8)
        y_bot = self.y - h
        self.rect(MARGIN_L, y_bot, CONTENT_W, h, fill=CALLOUT_BG, stroke=BORDER_LIGHT, lw=0.6)
        self.rect(MARGIN_L, y_bot, 3.5, h, fill=NAVY)
        cy = self.y - pad_y
        if title:
            self.draw_text(MARGIN_L + pad_x, cy - 9, title, "F2", 8.8, NAVY)
            cy -= 14
        for ls in blocks:
            self.draw_rich_lines(MARGIN_L + pad_x, cy, ls, 8.2, 11.0, TEXT_MAIN)
            cy -= len(ls) * 11.0 + 3
        self.y = y_bot - 8

    def kpi_strip(self, cards: list[tuple[str, str, str, tuple[float, float, float]]]) -> None:
        gap = 8.0
        card_w = (CONTENT_W - gap * (len(cards) - 1)) / len(cards)
        card_h = 66.0
        self.ensure(card_h + 10)
        y_bot = self.y - card_h
        for i, (label, value, sub, accent) in enumerate(cards):
            cx = MARGIN_L + i * (card_w + gap)
            self.rect(cx, y_bot, card_w, card_h, fill=WHITE, stroke=BORDER, lw=0.7)
            self.rect(cx, y_bot + card_h - 3.0, card_w, 3.0, fill=accent)
            self.draw_text(cx + 9, y_bot + card_h - 15, label, "F2", 6.9, TEXT_MUTED)
            self.draw_text(cx + 9, y_bot + card_h - 36, value, "F2", 18.0, NAVY)
            sub_lines = wrap_runs(sub, card_w - 18, 7.1)
            self.draw_rich_lines(cx + 9, y_bot + card_h - 42, sub_lines[:2], 7.1, 9.0, TEXT_MUTED)
        self.y = y_bot - 10

    def draw_table(
        self,
        headers: list[str],
        widths: list[float],
        rows: list[list[dict]],
        cell_size: float = 8.1,
        leading: float = 10.9,
    ) -> None:
        pad_x = 7.0
        pad_y = 5.5
        hdr_h = 22.0

        def render_header() -> None:
            y_bot = self.y - hdr_h
            self.rect(MARGIN_L, y_bot, CONTENT_W, hdr_h, fill=SLATE_HDR)
            cx = MARGIN_L
            for h_txt, w in zip(headers, widths):
                self.draw_text(cx + pad_x, y_bot + 7.5, h_txt, "F2", 8.1, WHITE)
                cx += w
            self.y = y_bot

        self.ensure(hdr_h + 26)
        render_header()

        for r_idx, row in enumerate(rows):
            prepared: list[tuple[str, list[list[Run]] | None, str | None]] = []
            max_h = 18.0
            for cell_data, w in zip(row, widths):
                ctype = cell_data.get("type", "text")
                if ctype == "badge":
                    prepared.append(("badge", None, cell_data["value"]))
                    max_h = max(max_h, 21.0)
                else:
                    ls = wrap_runs(cell_data["value"], w - 2 * pad_x, cell_data.get("size", cell_size))
                    prepared.append(("text", ls, cell_data.get("bold", False)))
                    ch = len(ls) * leading + 2 * pad_y
                    max_h = max(max_h, ch)

            if self.y - max_h < MARGIN_B:
                self.new_page()
                render_header()

            y_bot = self.y - max_h
            bg = hex_rgb("#E2E8F0") if (r_idx == len(rows) - 1 and row[0].get("total")) else (ZEBRA if r_idx % 2 == 1 else WHITE)
            self.rect(MARGIN_L, y_bot, CONTENT_W, max_h, fill=bg, stroke=BORDER_LIGHT, lw=0.45)

            cx = MARGIN_L
            for (ctype, ls, extra), w in zip(prepared, widths):
                if ctype == "badge":
                    b_bg, b_fg, b_label = BADGE_STYLE[str(extra)]
                    b_size = 6.9
                    bw = min(w - 8, text_width(b_label, "F2", b_size) + 12)
                    bx = cx + pad_x - 1
                    by = self.y - pad_y - 13.0
                    self.rect(bx, by, bw, 13.5, fill=b_bg)
                    self.draw_text(bx + 6, by + 4.1, b_label, "F2", b_size, b_fg)
                else:
                    if extra:
                        ls_bold = [[Run(r.text, "F2", r.color) for r in ln] for ln in (ls or [])]
                        self.draw_rich_lines(cx + pad_x, self.y - pad_y, ls_bold, cell_size, leading, TEXT_MAIN)
                    else:
                        self.draw_rich_lines(cx + pad_x, self.y - pad_y, ls or [[]], cell_size, leading, TEXT_MAIN)
                cx += w

            self.y = y_bot
        self.y -= 8

    def build_pdf(self, path: Path) -> int:
        total = len(self.pages)
        for pno, cmds in enumerate(self.pages, start=1):
            y_line = 31.0
            cmds.append(f"q 0.85 0.88 0.92 rg {MARGIN_L:.2f} {y_line:.2f} {CONTENT_W:.2f} 0.6 re f Q")
            left_txt = "ABOGATECH  |  Informe Final de Revisiones, Subsanaciones y QA en Vivo  |  01 diciembre 2026"
            right_txt = f"Página {pno} de {total}"
            rw = text_width(right_txt, "F1", 7.8)
            cmds.append(
                f"BT /F1 7.80 Tf 0.39 0.45 0.55 rg 1 0 0 1 {MARGIN_L:.2f} 19.00 Tm ({pdf_escape(left_txt)}) Tj ET"
            )
            cmds.append(
                f"BT /F1 7.80 Tf 0.39 0.45 0.55 rg 1 0 0 1 {PAGE_W - MARGIN_R - rw:.2f} 19.00 Tm ({pdf_escape(right_txt)}) Tj ET"
            )

        objects: list[bytes] = []

        def add_obj(body: bytes) -> int:
            objects.append(body)
            return len(objects)

        f1 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
        f2 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
        f3 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>")
        font_dict = f"<< /F1 {f1} 0 R /F2 {f2} 0 R /F3 {f3} 0 R >>".encode("ascii")

        pages_id_placeholder = add_obj(b"")
        page_ids: list[int] = []

        for cmds in self.pages:
            stream_data = ("\n".join(cmds)).encode("cp1252")
            compressed = zlib.compress(stream_data)
            c_id = add_obj(
                f"<< /Length {len(compressed)} /Filter /FlateDecode >>\nstream\n".encode("ascii")
                + compressed
                + b"\nendstream"
            )
            p_id = add_obj(
                f"<< /Type /Page /Parent {pages_id_placeholder} 0 R /MediaBox [0 0 {PAGE_W:.2f} {PAGE_H:.2f}] "
                f"/Resources << /Font {font_dict.decode('ascii')} >> /Contents {c_id} 0 R >>".encode("ascii")
            )
            page_ids.append(p_id)

        kids = " ".join(f"{pid} 0 R" for pid in page_ids)
        objects[pages_id_placeholder - 1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode("ascii")
        catalog_id = add_obj(f"<< /Type /Catalog /Pages {pages_id_placeholder} 0 R >>".encode("ascii"))

        out_buf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets: list[int] = [0]
        for idx, obj in enumerate(objects, start=1):
            offsets.append(len(out_buf))
            out_buf.extend(f"{idx} 0 obj\n".encode("ascii"))
            out_buf.extend(obj)
            out_buf.extend(b"\nendobj\n")

        xref_pos = len(out_buf)
        out_buf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
        for off in offsets[1:]:
            out_buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
        out_buf.extend(
            f"trailer\n<< /Size {len(objects) + 1} /Root {catalog_id} 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
        )
        path.write_bytes(bytes(out_buf))
        return total


def badge(status: str) -> dict:
    return {"type": "badge", "value": status}


def cell(text: str, bold: bool = False, total: bool = False) -> dict:
    return {"type": "text", "value": text, "bold": bold, "total": total}


def build_report() -> None:
    pdf = PdfBuilder()

    pdf.rect(MARGIN_L, pdf.y - 4.0, CONTENT_W, 4.0, fill=NAVY)
    pdf.y -= 16
    pdf.draw_text(MARGIN_L, pdf.y, "ABOGATECH  ·  INFORME FINAL DE AUDITORÍA Y CUMPLIMIENTO QA", "F2", 8.0, SLATE_HDR)
    pdf.y -= 24
    pdf.draw_text(MARGIN_L, pdf.y, "Estado de Revisiones, Subsanaciones y Pruebas en Vivo", "F2", 18.0, NAVY)
    pdf.y -= 18
    pdf.para(
        "Corte al <b>02 de diciembre de 2026</b> sobre los 50 hallazgos originales («ABOGATECH - Revisión QA»). "
        "Incluye verificación en el Supabase conectado, pruebas unitarias/SQL, revisión estática y recorridos autenticados en Google Chrome sobre <code>http://localhost:3000</code>.",
        size=9.0,
        leading=12.4,
        color=TEXT_MUTED,
        space_after=8.0,
    )

    pdf.kpi_strip([
        ("TOTAL REVISADO", "50", "13 func · 8 seg · 18 UX · 7 a11y · 4 rend", NAVY),
        ("SUBSANADOS", "43", "26 previos + 12 (01 dic) + 5 (02 dic) = 86%", hex_rgb("#16A34A")),
        ("FALTA TRAMO E2E", "3", "Solo #4 (UI cobros) · S03/S04 (cuota correo)", hex_rgb("#D97706")),
        ("PEND. / VERIF. HOST", "4", "2 arquitectura (S02, U13) · 2 medidos local", hex_rgb("#DC2626")),
    ])

    pdf.callout(
        [
            "<b>Código, tipos y tests (02/12/2026):</b> <code>npm run typecheck</code> aprobado (0 errores). <code>npm test</code> -> <b>58/58 pruebas aprobadas</b> (0 fallos, 0 omitidas), sumando caché de contexto (<code>R01</code>), auditoría legible (<code>U17</code>), trigger SQL de Agenda (<code>#10</code>) y migración preparada <code>U13</code> en PGlite.",
            "<b>Supabase confirmado (01-02/12/2026):</b> funciones críticas <code>YA_PARCHADO</code>, <code>protect_agenda_identity</code> aplicada, migraciones <code>202612010001</code>, <code>202612010002</code> y <code>202612010003</code> (#10) ejecutadas, política <code>Minimum password length = 12</code> y <code>Redirect URLs</code> configuradas en Auth.",
            "<b>Navegador Chrome autenticado (01-02/12/2026):</b> cerrado <b>#1</b> completo (crear/editar/archivar/eliminar en Papelera); <b>U17</b> validado en vivo con badges <code>CREAR</code>/<code>EDITAR</code>/<code>ELIMINAR</code> y tabla 3 columnas; <b>S04</b> MFA TOTP completo (<code>aal1 -> /mfa -> aal2</code>); <b>S08</b> Portal Cliente corregido y verificado en vivo; <b>#4</b> contrato, cuota y gasto probados en vivo.",
        ],
        title="Evidencia Consolidada (Código + Supabase + Navegador Chrome en Vivo)",
    )

    pdf.heading("1. Resumen Global por Categoría (Evolución 24 nov -> 02 dic)", level=1)
    pdf.draw_table(
        ["Categoría QA", "Total", "Subsanados (24n -> Hoy)", "Tramo E2E", "Pendiente", "Medido local"],
        [142, 36, 128, 70, 62, 73.28],
        [
            [cell("Errores funcionales (#1-#13)"), cell("13"), cell("7 -> <b>12</b> (+#1,#2,#6,#7,#10)"), cell("1 (#4)"), cell("0"), cell("0")],
            [cell("Seguridad (S01-S08)"), cell("8"), cell("1 -> <b>4</b> (+S05, S07, S08)"), cell("2 (S03, S04)"), cell("1 (S02)"), cell("1 (S06 local OK)")],
            [cell("UX, textos e idioma (U01-U18)"), cell("18"), cell("15 -> <b>17</b> (+U16, U17)"), cell("0"), cell("1 (U13)"), cell("0")],
            [cell("Accesibilidad (A01-A07)"), cell("7"), cell("3 -> <b>7</b> (+A01-A03, A07)"), cell("0"), cell("0"), cell("0")],
            [cell("Rendimiento y móvil (R01-R04)"), cell("4"), cell("0 -> <b>3</b> (+R01, R02, R04)"), cell("0"), cell("0"), cell("1 (R03 local OK)")],
            [cell("TOTAL", bold=True, total=True), cell("50", bold=True), cell("26 -> <b>43 (86%)</b>", bold=True), cell("3 (6%)", bold=True), cell("2 (4%)", bold=True), cell("2 (4%)", bold=True)],
        ],
    )

    pdf.heading(
        "2. Los 17 Puntos Subsanados entre el 01 y 02 de Diciembre (+26 previos = 43)",
        "Los 12 puntos cerrados el 01 dic más los 5 hallazgos cerrados entre el 01 y 02 dic (#1, #10, S08, U17 y R01).",
        level=1,
    )
    pdf.draw_table(
        ["ID", "Estado", "Módulo / Tema", "Evidencia de subsanación verificada"],
        [34, 88, 114, 275.28],
        [
            [cell("#1", bold=True), badge("Probado"), cell("Expedientes · CRUD y Papelera"), cell("Probado E2E en Chrome: alta de caso QA, edición de juzgado (<code>app_save_case 200</code>), archivo y borrado definitivo en Papelera tras confirmar <code>ELIMINAR</code>.")],
            [cell("#2", bold=True), badge("Probado"), cell("ABOGATECH IA"), cell("Probado en Chrome autenticado (<code>/asistente</code> -> <code>POST /api/asistente 200 OK</code>) con lectura real del Caso 01; extracción PDF verificada y salto de línea corregido.")],
            [cell("#6", bold=True), badge("Cumplido"), cell("Clientes · Teléfono y C.I."), cell("Validación de C.I. boliviana y teléfono >= 7 dígitos en <code>domain/validation/cliente.ts</code> (<code>qa-nov30.test.ts</code>) más límites SQL en <code>clients</code>.")],
            [cell("#7", bold=True), badge("Cumplido"), cell("Clientes · Área"), cell("«Áreas de sus expedientes» derivada de la <code>materia</code> de los casos en <code>clientes/[id]/page.tsx</code>, sin duplicar columna en <code>clients</code>.")],
            [cell("#10", bold=True), badge("Aplicado"), cell("Auditoría de Agenda"), cell("Trigger <code>audit_agenda_events</code> en <code>202612010003_agenda_audit_trigger.sql</code> verificado en PGlite (INSERT/UPDATE/DELETE) y ejecutado en Supabase.")],
            [cell("S05", bold=True), badge("Aplicado"), cell("RLS y permisos Agenda"), cell("Confirmado en Supabase: <code>private.can_access_agenda_event</code> = <code>YA_PARCHADO</code> y trigger <code>protect_agenda_identity</code> = <code>YA_APLICADO</code>; verificado en PGlite y Chrome.")],
            [cell("S07", bold=True), badge("Aplicado"), cell("Límites y validación servidor"), cell("Límites <code>maxLength</code> + <code>noValidate</code> en formularios, esquemas Zod en Server Actions y migración <code>202612010002_text_limits.sql</code> ejecutada en Supabase.")],
            [cell("S08", bold=True), badge("Probado"), cell("Portal cliente"), cell("Probado en vivo con rol <code>cliente</code>: ve solo su caso vía «Ver avance» con «Avance para el Cliente» y sin pestañas/edición internas; <code>/dashboard/clientes</code>, <code>/dashboard/equipo</code>, <code>/dashboard/finanzas</code>, <code>/dashboard/auditoria</code> y <code>/asistente</code> bloqueados.")],
            [cell("U16", bold=True), badge("Probado"), cell("Reportes y exportación"), cell("Período <code>Desde</code>/<code>Hasta</code> y moneda probados en vivo (<code>2026-01-01..2026-12-31</code> -> <code>200 OK</code>), gráficas sin warnings de Recharts y Excel/impresión validados.")],
            [cell("U17", bold=True), badge("Probado"), cell("Auditoría legible"), cell("Mapeo de módulos/campos/diffs en <code>domain/validation/auditoria.ts</code>, nombres con <code>profiles</code> en <code>auditoriaRepository.ts</code> y badges <code>CREAR</code>/<code>EDITAR</code>/<code>ELIMINAR</code> + tabla 3 columnas verificados en vivo en Chrome.")],
            [cell("A01", bold=True), badge("Cumplido"), cell("Etiquetas formularios"), cell("<code>0</code> controles sin nombre accesible y <code>0</code> <code>&lt;form&gt;</code> sin <code>noValidate</code> en escaneo TSX tras revisar formularios principales y secundarios.")],
            [cell("A02", bold=True), badge("Cumplido"), cell("Controles y zoom móvil"), cell("<code>viewport</code> sin bloqueo en <code>layout.tsx</code>; botones, switches, selects de filtro y entradas de archivo etiquetados.")],
            [cell("A03", bold=True), badge("Probado"), cell("Modales, trap y Escape"), cell("<code>useModalDialog</code> verificado 6/6 y probado en Chrome: modales abren con <code>role=\"dialog\"</code>, cierran con <code>Escape</code> y devuelven el foco.")],
            [cell("A07", bold=True), badge("Cumplido"), cell("Alertas y uso táctil"), cell("Validación en español en <code>/login</code> con <code>role=\"alert\"</code>; botones accesibles y acciones de tablas visibles sin hover.")],
            [cell("R01", bold=True), badge("Cumplido"), cell("Caché de contexto"), cell("<code>React cache</code> en <code>server.ts</code> y caché TTL 10 s + deduplicación en vuelo en <code>context-cache.ts</code>/<code>browser.ts</code> con limpieza en login/logout/MFA (verificado en <code>qa-dec01.test.ts</code>).")],
            [cell("R02", bold=True), badge("Probado"), cell("Paginación y búsqueda"), cell("Implementado en Clientes, Equipo (<code>app_list_team</code> + <code>202612010001</code>), Agenda y Expedientes (<code>casos-lectura.ts</code>); probado en vivo en Chrome.")],
            [cell("R04", bold=True), badge("Probado"), cell("Diseño móvil 375 px"), cell("Sin desbordamiento horizontal en 8 pantallas y verificado a <code>375x812</code> en <code>/dashboard/finanzas</code> y <code>/dashboard/agenda</code>.")],
        ],
    )

    pdf.heading("2.1 Resumen de los 26 puntos ya cumplidos previamente (24 nov)", level=2)
    pdf.draw_table(
        ["Categoría", "IDs cerrados", "Síntesis vigente confirmada en el repositorio"],
        [88, 128, 295.28],
        [
            [cell("Funcional (7)"), cell("#3, #5, #8, #9, #11, #12, #13"), cell("Alta potencial sin correo/CI; domicilio separado de oficina; estados/borrado Agenda; aviso de fechas; confirmación al crear cliente; Escape en modales; materias unificadas.")],
            [cell("Seguridad (1)"), cell("S01"), cell("Cabeceras en <code>next.config.ts</code>: <code>nosniff</code>, <code>Referrer-Policy</code>, <code>X-Frame-Options: DENY</code>, CSP Report-Only y HSTS (verificadas hoy en <code>GET /login</code>).")],
            [cell("UX / Idioma (15)"), cell("U01-U12, U14, U15, U18"), cell("Breadcrumb español, Mi perfil, fecha es-BO, skeletons, estados vacíos, campos por etapa, validaciones español, correo editable, año actual, campos penales con <code>inert</code>, botón inmediato, calendario español, tags Plantillas, iconos visibles, placeholder IA.")],
            [cell("Accesibilidad (3)"), cell("A04, A05, A06"), cell("Widget cerrado con <code>inert</code>, radios en tipo/etapa de cliente, cero <code>&lt;button&gt;</code> dentro de <code>&lt;Link&gt;</code>.")],
        ],
    )

    pdf.heading(
        "3. Tramos Menores por Confirmar (3) + Arquitectura y Hosting (4)",
        "Tras las pruebas en vivo del 02 dic, solo quedan 3 comprobaciones parciales acotadas, 2 mediciones de hosting final y 2 decisiones de diseño futuro.",
        level=1,
    )

    pdf.heading("3.1 Los 3 puntos con tramo puntual pendiente (#4, S03, S04)", level=2)
    pdf.draw_table(
        ["ID", "Estado", "Módulo / Tema", "Qué quedó verificado en vivo y qué tramo menor resta"],
        [34, 88, 114, 275.28],
        [
            [cell("#4", bold=True), badge("Parcial"), cell("Finanzas · Carga y anulación"), cell("<b>Hecho:</b> contrato, cuota <code>Pendiente</code> y gasto probados en vivo en Chrome + Reportes/Finanzas; RPCs <code>validate_payment_allocation</code> y <code>void_payment</code> en <code>YA_PARCHADO</code> y PGlite.<br/><b>Falta:</b> implementar en UI los botones de registrar cobro y anular pago (el modal actual avisa que se habilitará con flujo transaccional).")],
            [cell("S03", bold=True), badge("Parcial"), cell("Contraseñas >= 12 e invitación"), cell("<b>Hecho:</b> <code>12-128</code> chars restaurado en <code>password.ts</code>, <code>Minimum password length = 12</code> y <code>Redirect URLs</code> configurados en Supabase, <code>Require current password</code> desactivado, modal Equipo validado.<br/><b>Falta:</b> completar 1 envío real tras liberarse la cuota de emails por hora de Supabase Free (o SMTP propio).")],
            [cell("S04", bold=True), badge("Parcial"), cell("Recuperación y MFA TOTP"), cell("<b>Hecho:</b> MFA TOTP completo probado en vivo en Chrome (<code>/dashboard/seguridad</code> QR + código 6 dígitos -> logout -> <code>/mfa</code> obligatorio <code>aal2</code> -> <code>/dashboard</code>); <code>/reset-password</code> validado sin token.<br/><b>Falta:</b> confirmar 1 envío real de correo de recuperación fuera de la cuota gratuita/hora.")],
        ],
    )

    pdf.heading("3.2 Los 4 puntos de arquitectura futura y validación en hosting definitivo", level=2)
    pdf.draw_table(
        ["ID", "Estado", "Módulo / Tema", "Estado al 02 de diciembre y acción restante"],
        [34, 88, 114, 275.28],
        [
            [cell("S06", bold=True), badge("VerifLocal"), cell("CORS en /login"), cell("Verificado en Chrome sobre <code>/login</code> (<code>200 OK</code>): <b>no existe</b> <code>Access-Control-Allow-Origin: *</code>. Reconfirmar con <code>curl -I</code> en Vercel.")],
            [cell("R03", bold=True), badge("VerifLocal"), cell("Latencia Finanzas y Reportes"), cell("Medido con Chrome DevTools Trace en local: Finanzas <b>LCP 2,891 ms</b> y Reportes <b>LCP 3,003 ms</b>, CLS 0.00, 0 errores. Reconfirmar en producción con datos.")],
            [cell("S02", bold=True), badge("Pendiente"), cell("Cookie de sesión JS"), cell("<code>cookie-options.ts</code> sigue sin <code>HttpOnly</code> y CSP en Report-Only con <code>'unsafe-inline'</code> porque 5 módulos cliente usan <code>supabase/client</code>. Requiere migración a servidor/nonces.")],
            [cell("U13", bold=True), badge("Pendiente"), cell("Sala y recordatorios Agenda"), cell("Migración <code>202612010004_agenda_room_reminders.sql</code> creada y probada en PGlite; falta aplicarla en Supabase y conectar los 3 campos en la UI de Agenda.")],
        ],
    )

    pdf.new_page()
    pdf.heading("4. Resumen Ejecutivo para Dirección / Cierre", level=1)
    pdf.callout(
        [
            "<b>Cumplimiento consolidado:</b> <b>43 de 50 hallazgos (86%)</b> ya están subsanados con respaldo en código, pruebas automatizadas (<code>58/58</code>), SQL ejecutado en Supabase y recorridos autenticados en Chrome (incluyendo <code>#1</code>, <code>#10</code>, <code>S08</code>, <code>U17</code> y <code>R01</code>).",
            "<b>Bloques casi cerrados (3):</b> <code>S04</code> ya pasó MFA TOTP completo en vivo y <code>S03</code> tiene su política <code>min=12</code> configurada en Supabase (solo sujetos a cuota horaria de correo gratuito para envío real); <code>#4</code> aprobó el ciclo actual de Contrato + Cuotas + Gastos en vivo y espera UI futura de cobros/anulaciones.",
            "<b>Alcance futuro (4):</b> 2 validaciones de despliegue final en Vercel (<code>S06</code>, <code>R03</code>) y 2 mejoras arquitectónicas/funcionales planificadas (<code>S02</code> cookies <code>HttpOnly</code> y <code>U13</code> campos de Agenda con migración ya preparada).",
        ],
        title="Dictamen Técnico Final (02/12/2026)",
    )

    return pdf.build_pdf(OUT)


if __name__ == "__main__":
    pages = build_report()
    print(f"PDF generated: {OUT} ({pages} pages, {OUT.stat().st_size} bytes)")
