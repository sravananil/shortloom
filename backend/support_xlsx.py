"""
Zero-dependency OOXML (.xlsx) workbook generator for EditorsHall Support exports.
Produces valid multi-sheet Excel workbooks readable by Microsoft Excel, LibreOffice, and openpyxl/pandas.
"""

import io
import zipfile
from xml.sax.saxutils import escape


def _col_letter(idx_1based: int) -> str:
    res = ""
    n = idx_1based
    while n > 0:
        n, rem = divmod(n - 1, 26)
        res = chr(65 + rem) + res
    return res


def _sanitize_xml_text(val) -> str:
    if val is None:
        return ""
    s = str(val)
    # Strip ASCII control chars invalid in XML 1.0 except tab/newline/CR
    cleaned = "".join(ch for ch in s if ch in ("\t", "\n", "\r") or ord(ch) >= 32)
    # Guard Excel formula injection when string starts with =, +, -, @
    if cleaned and cleaned[0] in ("=", "+", "-", "@"):
        cleaned = "'" + cleaned
    return cleaned


def _build_sheet_xml(rows: list, headers: list) -> str:
    col_widths = [max(len(str(h)) + 4, 12) for h in headers]
    for r in rows[:200]:
        for idx, val in enumerate(r):
            if idx < len(col_widths):
                col_widths[idx] = min(60, max(col_widths[idx], min(48, len(str(val or "")) + 3)))

    cols_xml = "".join(
        f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>'
        for i, w in enumerate(col_widths, 1)
    )

    xml_rows = []
    # Header row (style s="1": bold shaded header)
    hdr_cells = []
    for c_idx, h in enumerate(headers, 1):
        ref = f"{_col_letter(c_idx)}1"
        txt = escape(_sanitize_xml_text(h))
        hdr_cells.append(f'<c r="{ref}" t="inlineStr" s="1"><is><t>{txt}</t></is></c>')
    xml_rows.append(f'<row r="1">{"".join(hdr_cells)}</row>')

    # Data rows
    for r_idx, row in enumerate(rows, 2):
        cells = []
        for c_idx, val in enumerate(row, 1):
            ref = f"{_col_letter(c_idx)}{r_idx}"
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                cells.append(f'<c r="{ref}"><v>{val}</v></c>')
            else:
                txt = escape(_sanitize_xml_text(val))
                cells.append(f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{txt}</t></is></c>')
        xml_rows.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<cols>{cols_xml}</cols>'
        f'<sheetData>{"".join(xml_rows)}</sheetData>'
        '</worksheet>'
    )


def build_support_xlsx_bytes(tickets: list, ratings: list) -> bytes:
    """Build a 2-sheet .xlsx binary payload containing Support Tickets and User Ratings."""
    ticket_headers = [
        "Ticket ID",
        "Name",
        "Email",
        "Category",
        "Subject",
        "Message",
        "Rating",
        "Attachment",
        "Status",
        "Internal Notes",
        "Created At",
        "Updated At",
    ]
    ticket_rows = [
        [
            t.get("ticket_id", ""),
            t.get("name", ""),
            t.get("email", ""),
            t.get("category", ""),
            t.get("subject", ""),
            t.get("message", ""),
            t.get("rating") if t.get("rating") is not None else "",
            t.get("attachment_path") or "",
            t.get("status", "New"),
            t.get("internal_notes") or "",
            t.get("created_at", ""),
            t.get("updated_at", ""),
        ]
        for t in tickets
    ]

    rating_headers = [
        "Feedback ID",
        "Name",
        "Email",
        "Rating",
        "Feedback",
        "Source",
        "Created At",
    ]
    rating_rows = [
        [
            r.get("feedback_id", ""),
            r.get("name") or "",
            r.get("email") or "",
            r.get("rating") if r.get("rating") is not None else "",
            r.get("feedback_text") or "",
            r.get("source") or "support_center",
            r.get("created_at", ""),
        ]
        for r in ratings
    ]

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        '</Types>'
    )

    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )

    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets>'
        '<sheet name="Support Tickets" sheetId="1" r:id="rId1"/>'
        '<sheet name="User Ratings" sheetId="2" r:id="rId2"/>'
        '</sheets>'
        '</workbook>'
    )

    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '</Relationships>'
    )

    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<fonts count="2">'
        '<font><sz val="11"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
        '</fonts>'
        '<fills count="3">'
        '<fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FF6D28D9"/></patternFill></fill>'
        '</fills>'
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="2">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
        '</cellXfs>'
        '</styleSheet>'
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/styles.xml", styles_xml)
        zf.writestr("xl/worksheets/sheet1.xml", _build_sheet_xml(ticket_rows, ticket_headers))
        zf.writestr("xl/worksheets/sheet2.xml", _build_sheet_xml(rating_rows, rating_headers))
    return buf.getvalue()


def build_waitlist_xlsx_bytes(waitlist_entries: list) -> bytes:
    """Build a single-sheet .xlsx workbook containing Pro Waitlist registrations."""
    headers = [
        "Waitlist ID",
        "User ID",
        "Email",
        "Name",
        "Requested Features",
        "Feature Notes",
        "Source",
        "Consent Given",
        "Status",
        "Admin Notes",
        "Created At",
        "Updated At",
    ]
    rows = []
    for w in waitlist_entries:
        feats = w.get("requested_features") or []
        feats_str = ", ".join(str(x) for x in feats) if isinstance(feats, list) else str(feats)
        rows.append([
            w.get("waitlist_id", ""),
            w.get("user_id") or "",
            w.get("email", ""),
            w.get("name") or "",
            feats_str,
            w.get("feature_notes") or "",
            w.get("source") or "",
            "Yes" if w.get("consent_given", True) else "No",
            w.get("status", "Waiting"),
            w.get("admin_notes") or "",
            w.get("created_at", ""),
            w.get("updated_at", ""),
        ])

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        '</Types>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Pro Waitlist" sheetId="1" r:id="rId1"/></sheets>'
        '</workbook>'
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '</Relationships>'
    )
    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/package/2006/main">'
        '<fonts count="2">'
        '<font><sz val="11"/><name val="Calibri"/></font>'
        '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
        '</fonts>'
        '<fills count="3">'
        '<fill><patternFill patternType="none"/></fill>'
        '<fill><patternFill patternType="gray125"/></fill>'
        '<fill><patternFill patternType="solid"><fgColor rgb="FF6D28D9"/></patternFill></fill>'
        '</fills>'
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        '<cellXfs count="2">'
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
        '</cellXfs>'
        '</styleSheet>'
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/styles.xml", styles_xml)
        zf.writestr("xl/worksheets/sheet1.xml", _build_sheet_xml(rows, headers))
    return buf.getvalue()
