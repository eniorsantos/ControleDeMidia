"""
Serviço de Relatórios — gera PDF e Excel de inserções por campanha/agência.
"""
from datetime import date
from typing import List, Optional
from io import BytesIO


# ── Excel ─────────────────────────────────────────────────────

def generate_excel(
    title: str,
    rows: List[dict],
    columns: List[tuple],  # [(header, field_key), ...]
) -> BytesIO:
    """
    Gera um arquivo Excel em memória.
    columns: lista de (header_label, dict_key)
    """
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = "Relatório"

    # ── Título ────────────────────────────────────────────────
    ws.merge_cells(f"A1:{get_column_letter(len(columns))}1")
    title_cell = ws["A1"]
    title_cell.value = title
    title_cell.font  = Font(bold=True, size=14, color="FFFFFF")
    title_cell.fill  = PatternFill("solid", fgColor="1a1a2e")
    title_cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 30

    # ── Cabeçalhos ────────────────────────────────────────────
    header_fill   = PatternFill("solid", fgColor="2d2d44")
    header_font   = Font(bold=True, color="e8ff47", size=11)
    thin_border   = Border(
        left=Side(style="thin", color="333355"),
        right=Side(style="thin", color="333355"),
        bottom=Side(style="thin", color="333355"),
    )

    for col_idx, (header, _) in enumerate(columns, start=1):
        cell = ws.cell(row=2, column=col_idx, value=header)
        cell.font      = header_font
        cell.fill      = header_fill
        cell.alignment = Alignment(horizontal="center")
        cell.border    = thin_border

    # ── Dados ─────────────────────────────────────────────────
    alt_fill = PatternFill("solid", fgColor="13131c")
    for row_idx, row_data in enumerate(rows, start=3):
        fill = alt_fill if row_idx % 2 == 0 else None
        for col_idx, (_, key) in enumerate(columns, start=1):
            val  = row_data.get(key, "")
            cell = ws.cell(row=row_idx, column=col_idx, value=val)
            cell.border    = thin_border
            cell.alignment = Alignment(horizontal="center" if isinstance(val, (int, float)) else "left")
            if fill:
                cell.fill = fill

    # ── Largura automática ────────────────────────────────────
    for col_idx, (header, key) in enumerate(columns, start=1):
        max_len = max(
            len(str(header)),
            *[len(str(r.get(key, ""))) for r in rows],
        ) if rows else len(header)
        ws.column_dimensions[get_column_letter(col_idx)].width = min(max_len + 4, 40)

    # ── Totalizador ───────────────────────────────────────────
    total_row = len(rows) + 3
    # Encontra colunas numéricas
    for col_idx, (header, key) in enumerate(columns, start=1):
        vals = [r.get(key) for r in rows if isinstance(r.get(key), (int, float))]
        if vals:
            total_cell = ws.cell(row=total_row, column=col_idx, value=sum(vals))
            total_cell.font   = Font(bold=True, color="e8ff47")
            total_cell.fill   = PatternFill("solid", fgColor="1a1a2e")
            total_cell.border = thin_border
        elif col_idx == 1:
            cell = ws.cell(row=total_row, column=col_idx, value="TOTAL")
            cell.font = Font(bold=True, color="e8ff47")
            cell.fill = PatternFill("solid", fgColor="1a1a2e")

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


# ── PDF ───────────────────────────────────────────────────────

def generate_pdf(
    title: str,
    subtitle: str,
    rows: List[dict],
    columns: List[tuple],
    summary: Optional[dict] = None,
) -> BytesIO:
    """
    Gera um PDF em memória com ReportLab.
    """
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import cm
    from reportlab.platypus import (
        SimpleDocTemplate, Table, TableStyle, Paragraph,
        Spacer, HRFlowable,
    )
    from reportlab.lib.enums import TA_CENTER, TA_LEFT

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(A4) if len(columns) > 5 else A4,
        rightMargin=1.5*cm, leftMargin=1.5*cm,
        topMargin=1.5*cm, bottomMargin=1.5*cm,
    )

    # Cores
    C_DARK   = colors.HexColor("#1a1a2e")
    C_MID    = colors.HexColor("#2d2d44")
    C_ACCENT = colors.HexColor("#e8ff47")
    C_LIGHT  = colors.HexColor("#e8e8f0")
    C_ALT    = colors.HexColor("#13131c")

    styles = getSampleStyleSheet()
    style_title = ParagraphStyle("title", fontSize=18, textColor=C_ACCENT,
                                  alignment=TA_CENTER, fontName="Helvetica-Bold", spaceAfter=4)
    style_sub   = ParagraphStyle("sub",   fontSize=10, textColor=C_LIGHT,
                                  alignment=TA_CENTER, fontName="Helvetica", spaceAfter=16)
    style_label = ParagraphStyle("lbl",   fontSize=9,  textColor=C_LIGHT,
                                  fontName="Helvetica-Bold")

    elements = []

    # Cabeçalho do documento
    elements.append(Paragraph(title, style_title))
    elements.append(Paragraph(subtitle, style_sub))
    elements.append(HRFlowable(width="100%", thickness=1, color=C_ACCENT))
    elements.append(Spacer(1, 0.4*cm))

    # Resumo (cards de métricas)
    if summary:
        summary_data = [[
            Paragraph(f"<b>{v}</b><br/><font size=7>{k}</font>", style_label)
            for k, v in summary.items()
        ]]
        summary_table = Table(summary_data, colWidths=[4*cm]*len(summary))
        summary_table.setStyle(TableStyle([
            ("BACKGROUND", (0,0), (-1,-1), C_MID),
            ("TEXTCOLOR",  (0,0), (-1,-1), C_LIGHT),
            ("ALIGN",      (0,0), (-1,-1), "CENTER"),
            ("ROWBACKGROUNDS", (0,0), (-1,-1), [C_MID]),
            ("BOX",        (0,0), (-1,-1), 1, C_DARK),
            ("INNERGRID",  (0,0), (-1,-1), 0.5, C_DARK),
            ("TOPPADDING",    (0,0), (-1,-1), 8),
            ("BOTTOMPADDING", (0,0), (-1,-1), 8),
        ]))
        elements.append(summary_table)
        elements.append(Spacer(1, 0.5*cm))

    # Tabela de dados
    headers    = [col[0] for col in columns]
    table_data = [headers] + [
        [str(row.get(col[1], "—")) for col in columns]
        for row in rows
    ]

    page_w = (landscape(A4)[0] if len(columns) > 5 else A4[0]) - 3*cm
    col_w  = page_w / len(columns)

    t = Table(table_data, colWidths=[col_w]*len(columns), repeatRows=1)
    row_bgs = [C_ALT, C_MID]
    t.setStyle(TableStyle([
        # Cabeçalho
        ("BACKGROUND", (0,0), (-1,0), C_DARK),
        ("TEXTCOLOR",  (0,0), (-1,0), C_ACCENT),
        ("FONTNAME",   (0,0), (-1,0), "Helvetica-Bold"),
        ("FONTSIZE",   (0,0), (-1,0), 9),
        ("ALIGN",      (0,0), (-1,0), "CENTER"),
        # Dados
        ("FONTNAME",   (0,1), (-1,-1), "Helvetica"),
        ("FONTSIZE",   (0,1), (-1,-1), 8),
        ("TEXTCOLOR",  (0,1), (-1,-1), C_LIGHT),
        ("ALIGN",      (0,1), (-1,-1), "CENTER"),
        ("ROWBACKGROUNDS", (0,1), (-1,-1), row_bgs),
        # Bordas
        ("BOX",       (0,0), (-1,-1), 1, C_DARK),
        ("INNERGRID", (0,0), (-1,-1), 0.3, C_DARK),
        # Padding
        ("TOPPADDING",    (0,0), (-1,-1), 5),
        ("BOTTOMPADDING", (0,0), (-1,-1), 5),
        ("LEFTPADDING",   (0,0), (-1,-1), 6),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
    ]))
    elements.append(t)

    # Rodapé com data de geração
    elements.append(Spacer(1, 0.4*cm))
    from datetime import datetime
    elements.append(Paragraph(
        f"Gerado em {datetime.now().strftime('%d/%m/%Y %H:%M')} · MediaOS Campaign API",
        ParagraphStyle("footer", fontSize=7, textColor=C_MID, alignment=TA_CENTER),
    ))

    doc.build(elements)
    buf.seek(0)
    return buf
