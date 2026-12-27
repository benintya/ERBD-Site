"""Turn the official AIESEC in UI .docx templates into docxtemplater templates.

Usage: python3 convert.py <tpl_src dir> <out dir>
Every replacement is asserted, so if FGL changes a template wording the script
fails loudly instead of producing a broken template.
"""
import copy, sys, os, re
import docx
from docx.oxml.ns import qn

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)


# ---------- generic helpers ----------
def replace_in_par(p, old, new):
    runs = p.runs
    text = ''.join(r.text for r in runs)
    idx = text.find(old)
    assert idx >= 0, f'not found: {old!r} in {text[:120]!r}'
    end = idx + len(old)
    pos, s_run, e_run = 0, None, None
    for i, r in enumerate(runs):
        l = len(r.text)
        if s_run is None and idx < pos + l:
            s_run, s_off = i, idx - pos
        if s_run is not None and end <= pos + l:
            e_run, e_off = i, end - pos
            break
        pos += l
    if s_run == e_run:
        t = runs[s_run].text
        runs[s_run].text = t[:s_off] + new + t[e_off:]
    else:
        runs[s_run].text = runs[s_run].text[:s_off] + new
        for r in runs[s_run + 1:e_run]:
            r.text = ''
        runs[e_run].text = runs[e_run].text[e_off:]


def set_text(p, new):
    replace_in_par(p, p.text, new) if p.text else p.add_run(new)


def append_text(p, s):
    runs = p.runs
    target = runs[-1] if runs else p.add_run('')
    target.text += s


def insert_after(p, text):
    new = copy.deepcopy(p._p)
    p._p.addnext(new)
    np_ = docx.text.paragraph.Paragraph(new, p._parent)
    for r in np_.runs[1:]:
        r._r.getparent().remove(r._r)
    if np_.runs:
        np_.runs[0].text = text
    else:
        np_.add_run(text)
    return np_


def insert_before(p, text):
    np_ = insert_after(p, text)
    p._p.addprevious(np_._p)
    return np_


def delete(p):
    p._p.getparent().remove(p._p)


def wrap_loop(p_first, p_last, name):
    insert_before(p_first, '{#%s}' % name)
    insert_after(p_last, '{/%s}' % name)


def strip_highlight(d):
    for el in d.element.body.iter(qn('w:highlight')):
        el.getparent().remove(el)


def strip_comments(d):
    body = d.element.body
    for tag in ('w:commentRangeStart', 'w:commentRangeEnd'):
        for el in list(body.iter(qn(tag))):
            el.getparent().remove(el)
    for ref in list(body.iter(qn('w:commentReference'))):
        r = ref.getparent()
        r.getparent().remove(r)
    part = d.part
    for rid, rel in list(part.rels.items()):
        if rel.reltype.endswith('/comments') or 'commentsExtended' in rel.reltype:
            part.drop_rel(rid)


def fix_tag_fonts(d, default_font='Times New Roman', default_sz='24'):
    """Tag runs without their own font inherit the docDefault (Arial). Copy the rPr of a sibling run."""
    def paras():
        for t in d.tables:
            for row in t.rows:
                for c in row.cells:
                    yield from c.paragraphs
        yield from d.paragraphs
    for p in paras():
        runs = p.runs
        for i, r in enumerate(runs):
            if '{' not in r.text or r._r.find('.//' + qn('w:rFonts')) is not None:
                continue
            donor = next((x for x in runs[:i][::-1] if x._r.find('.//' + qn('w:rFonts')) is not None), None) \
                or next((x for x in runs[i + 1:] if x._r.find('.//' + qn('w:rFonts')) is not None), None)
            old = r._r.find(qn('w:rPr'))
            if old is not None:
                r._r.remove(old)
            if donor is not None:
                rpr = copy.deepcopy(donor._r.find(qn('w:rPr')))
                for tag in ('w:b', 'w:bCs', 'w:i', 'w:iCs', 'w:u', 'w:highlight'):
                    for el in rpr.findall(qn(tag)):
                        rpr.remove(el)
                r._r.insert(0, rpr)
            else:
                r.font.name = default_font


def fix_headers(d):
    """Remove highlights and replace the VML horizontal rule (shown as a yellow bar in Google Docs) with a bottom border."""
    from docx.oxml import parse_xml
    for sec in d.sections:
        for part in (sec.header, sec.first_page_header, sec.even_page_header, sec.footer, sec.first_page_footer):
            if part is None or part._element is None:
                continue
            el = part._element
            for h in list(el.iter(qn('w:highlight'))):
                h.getparent().remove(h)
            for p in part.paragraphs:
                if '<w:pict' in p._p.xml and 'o:hr="t"' in p._p.xml:
                    for r in list(p._p.findall(qn('w:r'))):
                        if r.find(qn('w:pict')) is not None:
                            p._p.remove(r)
                    ppr = p._p.get_or_add_pPr()
                    bdr = parse_xml('<w:pBdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                                    '<w:bottom w:val="single" w:sz="12" w:space="1" w:color="A0A0A0"/></w:pBdr>')
                    # pBdr must come before spacing/jc in pPr
                    anchor = ppr.find(qn('w:spacing'))
                    if anchor is None:
                        anchor = ppr.find(qn('w:jc'))
                    if anchor is not None:
                        anchor.addprevious(bdr)
                    else:
                        ppr.append(bdr)
                    # keep the rule thin: tiny font on the empty line
                    for r in p.runs:
                        r.font.size = docx.shared.Pt(2)


def keep_table_together(t, first_row_height=None):
    """Rows can't break across pages and stay on the same page as each other (cantSplit + keep with next)."""
    from docx.oxml import parse_xml
    W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    rows = t.rows
    for i, row in enumerate(rows):
        trpr = row._tr.get_or_add_trPr()
        for el in trpr.findall(qn('w:cantSplit')) + trpr.findall(qn('w:trHeight')):
            trpr.remove(el)
        trpr.insert(0, parse_xml(f'<w:cantSplit {W} w:val="1"/>'))
        if i == 0 and first_row_height:
            trpr.insert(1, parse_xml(f'<w:trHeight {W} w:val="{first_row_height}" w:hRule="atLeast"/>'))
        if i < len(rows) - 1:
            for c in row.cells:
                for p in c.paragraphs:
                    p.paragraph_format.keep_with_next = True


def find(paras, *subs, start=0):
    for i in range(start, len(paras)):
        if all(s in paras[i].text for s in subs):
            return i
    raise AssertionError(f'paragraph with {subs} not found')


# ---------- LoA ----------
def convert_loa(name, monetary):
    d = docx.Document(os.path.join(SRC, name))
    t = d.tables[0]
    col = lambda c: [cell for cell in [row.cells[c] for row in t.rows]]

    def cell_with(c, *subs):
        for cell in col(c):
            if all(s in cell.text for s in subs):
                return cell
        raise AssertionError(f'cell {c} with {subs} not found')

    # --- opening block ---
    for c, partner_title, signph in ((0, 'NAMA RESMI PARTNER', '[HARI, TANGGAL penandatanganan]'),
                                     (1, 'PARTNER’S LEGAL NAME', '[DAY, DATE of signing]')):
        ps = cell_with(c, '[NUMBER BY FGL]').paragraphs
        replace_in_par(ps[find(ps, partner_title)], partner_title, '{partnerNameUpper}')
        replace_in_par(ps[find(ps, '[NUMBER BY FGL]')], '[NUMBER BY FGL]', '{number}')
        replace_in_par(ps[find(ps, signph)], signph, '{signDate%s}' % ('Id' if c == 0 else 'En'))
        p = ps[find(ps, '[Benintya Farrel Armaya/Bintang Arieta Ramadhia]')]
        replace_in_par(p, '[Benintya Farrel Armaya/Bintang Arieta Ramadhia]', '{aiesecRep}')
        replace_in_par(p, '[External Relations/Business Development]', '{aiesecDept}')
        p = ps[find(ps, 'PT. MINUM KOPI')]
        replace_in_par(p, 'PT. MINUM KOPI', '{partnerName}')
        if c == 0:
            addr = re.search(r'berkedudukan hukum di\s*(.*?), dalam hal ini', p.text).group(1)
            replace_in_par(p, addr, '{partnerAddress}')
            replace_in_par(p, 'Siti Nurbaya', '{partnerRep}')
            replace_in_par(p, 'Wakil Direktur', '{partnerRepTitleId}')
        else:
            addr = re.search(r'having its legal domicile in\s*(.*?), in this matter', p.text).group(1)
            replace_in_par(p, addr, '{partnerAddress}')
            replace_in_par(p, 'Siti Nurbaya', '{partnerRep}')
            replace_in_par(p, 'her capacity', '{partnerRepPoss} capacity')
            replace_in_par(p, 'Vice Director', '{partnerRepTitleEn}')

    for c, lang in ((0, 'Id'), (1, 'En')):
        ps = cell_with(c, '[FILL WITH COMPANY DETAILS]').paragraphs
        replace_in_par(ps[find(ps, '[FILL WITH COMPANY DETAILS]')], '[FILL WITH COMPANY DETAILS]', '{partnerSector%s}' % lang)

    # --- Pasal 2 & 3 obligations ---
    for c, lang in ((0, 'id'), (1, 'en')):
        for marker, loop, extra in (
                (('[ELABORASI KEWAJIBAN PIHAK PERTAMA',), 'obl1', '[klausul tambahan'),
                (('[ELABORASI KEWAJIBAN PIHAK KEDUA',), 'obl2', '[klausul tambahan'),
                (('[ELABORATION OF FIRST PARTY',), 'obl1', '[additional clause'),
                (('[ELABORATION OF SECOND PARTY',), 'obl2', '[additional clause')):
            try:
                cell = cell_with(c, *marker)
            except AssertionError:
                continue
            ps = cell.paragraphs
            delete(ps[find(ps, extra)])
            ps = cell.paragraphs
            p = ps[find(ps, *marker)]
            set_text(p, '{%s}' % lang)
            wrap_loop(p, p, loop)

    # --- Pasal 4 cooperation plans ---
    for c, lang, fixed, item, notfixed in (
            (0, 'id', ('[JIKA JADWAL', 'TELAH'), '[ELABORATE APA AJA', ('[JIKA JADWAL', 'BELUM')),
            (1, 'en', ('[IF THE SCHEDULE', 'ARE FIXED'), '[ELABORATE ON THE', ('[IF THE SCHEDULE', 'NOT FIXED'))):
        cell = cell_with(c, *fixed)
        ps = cell.paragraphs
        i_item, i_nf = find(ps, item), find(ps, *notfixed)
        for p in ps[i_item + 1:i_nf]:
            if p.text.strip():
                delete(p)
        ps = cell.paragraphs
        set_text(ps[find(ps, *fixed)], '{#plans}')
        p = ps[find(ps, item)]
        set_text(p, '{%s}' % lang)
        insert_after(p, '{/plans}')
        ps = cell.paragraphs
        i_nf = find(ps, *notfixed)
        set_text(ps[i_nf], '{^plans}')
        insert_after(ps[i_nf + 1], '{/plans}')

    # --- Pasal 5 transaction (monetary only) ---
    if monetary:
        ps = cell_with(0, 'berhak menerima dana sebanyak').paragraphs
        p = ps[find(ps, 'berhak menerima dana sebanyak')]
        replace_in_par(p, 'PIHAK [PERTAMA/KEDUA]', 'PIHAK {recvId}')
        replace_in_par(p, 'RpXXX.XXX,00', 'Rp{amount},00')
        insert_before(p, '{#isCash}')
        ps = p._parent.paragraphs
        bp = ps[find(ps, '[BANK DETAILS]')]
        replace_in_par(bp, '[BANK DETAILS]', '{bankDetailsId}')
        bp.alignment = 0
        i = find(ps, '[untuk kerjasama in-kind')
        set_text(ps[i], '{/isCash}')
        insert_after(ps[i], '{#isInKind}')
        ps = p._parent.paragraphs
        p = ps[find(ps, '[sebut nama barang]')]
        replace_in_par(p, 'PIHAK [PERTAMA/KEDUA]', 'PIHAK {recvId}')
        replace_in_par(p, '[sebut nama barang]', '{itemId}')
        replace_in_par(p, ' XX pcs', ' {itemQty} pcs')
        replace_in_par(p, 'RpXXX.XXX,00', 'Rp{itemValue},00')
        replace_in_par(ps[find(ps, '[sebut nama tempat]')], '[sebut nama tempat]', '{handoverPlace}')
        p = ps[find(ps, 'Pengantaran barang')]
        replace_in_par(p, '[PERTAMA/KEDUA]', '{deliverId}')
        insert_after(p, '{/isInKind}')

        ps = cell_with(1, 'entitled to receive funds').paragraphs
        p = ps[find(ps, 'entitled to receive funds')]
        replace_in_par(p, 'THE [FIRST/SECOND] PARTY', 'THE {recvEn} PARTY')
        replace_in_par(p, 'IDR XXX.XXX', 'IDR {amount}')
        insert_before(p, '{#isCash}')
        ps = p._parent.paragraphs
        bp = ps[find(ps, '[BANK DETAILS]')]
        replace_in_par(bp, '[BANK DETAILS]', '{bankDetailsEn}')
        bp.alignment = 0
        i = find(ps, '[For in-kind agreement')
        set_text(ps[i], '{/isCash}')
        insert_after(ps[i], '{#isInKind}')
        ps = p._parent.paragraphs
        p = ps[find(ps, '[specify the item]')]
        replace_in_par(p, '[FIRST/SECOND] PARTY', 'THE {recvEn} PARTY')
        replace_in_par(p, '[specify the item]', '{itemEn}')
        replace_in_par(p, 'of XX pcs', 'of {itemQty} pcs')
        replace_in_par(p, 'IDR XXX.XXX', 'IDR {itemValue}')
        replace_in_par(ps[find(ps, '[specify the location]')], '[specify the location]', '{handoverPlace}')
        p = ps[find(ps, 'delivery of the goods')]
        replace_in_par(p, '[FIRST/SECOND] PARTY', 'THE {deliverEn} PARTY')
        insert_after(p, '{/isInKind}')

    # --- Agreement period ---
    ps = cell_with(0, 'Jangka waktu Surat Perjanjian ini berlaku').paragraphs
    p = ps[find(ps, 'Jangka waktu Surat Perjanjian ini berlaku')]
    replace_in_par(p, '1 (satu) tahun', '{durationId}')
    replace_in_par(p, '1 September 2026', '{startId}')
    replace_in_par(p, '31 Oktober 2026', '{endId}')
    ps = cell_with(1, 'is valid for a period of').paragraphs
    p = ps[find(ps, 'is valid for a period of')]
    replace_in_par(p, '1 (one) year', '{durationEn}')
    replace_in_par(p, '1st September 2026', '{startEn}')
    replace_in_par(p, '31st October 2026', '{endEn}')

    # --- Coordinator ---
    for c, labels in ((0, ('Nama', 'Jabatan', 'Telp/fax', 'Email', 'Alamat')),
                      (1, ('Name', 'Position', 'Telp/fax', 'Email', 'Address'))):
        cell = cell_with(c, labels[0], labels[1], 'Telp/fax')
        ps = cell.paragraphs
        p = ps[find(ps, '[Benintya Farrel Armaya/Bintang Arieta Ramadhia]')]
        replace_in_par(p, '[Benintya Farrel Armaya/Bintang Arieta Ramadhia]', '{aiesecRep}')
        p = ps[find(ps, '[External Relations/Business Development]')]
        replace_in_par(p, '[External Relations/Business Development]', '{aiesecDept}')
        i_tel = find(ps, 'Telp/fax')
        append_text(ps[i_tel], '{aiesecPhone}')
        append_text(ps[find(ps, labels[3], start=i_tel)], '{aiesecEmail}')
        i_name2 = find(ps, labels[0], start=i_tel + 2)
        lang = 'Id' if c == 0 else 'En'
        for lab, tag in zip(labels, ('coordName', 'coordTitle' + lang, 'coordPhone', 'coordEmail', 'coordAddress')):
            p = ps[find(ps, lab, start=i_name2)]
            for r in reversed(p.runs):   # drop trailing blanks after the colon
                if r.text.strip() == '' and r.text != '\t':
                    r.text = ''
                else:
                    break
            append_text(p, ' {%s}' % tag if not p.text.endswith(' ') else '{%s}' % tag)
            p.alignment = 0
            ind = p._p.pPr.find(qn('w:ind')) if p._p.pPr is not None else None
            if ind is not None and lab != labels[0]:
                p._p.pPr.remove(ind)

    # --- Signature table ---
    st = d.tables[1]
    for cell in (c for row in st.rows for c in row.cells):
        for p in cell.paragraphs:
            for old, new in (('[Nama Lengkap LCVP]', '{aiesecRep}'), ('[xxx]', '{aiesecDept}'),
                             ('[NAMA LENGKAP]', '{partnerRep}'), ('[Nama Lengkap]', '{partnerRep}'),
                             ('[ROLE]', '{partnerRepTitleId}'), ('[Role]', '{partnerRepTitleId}'),
                             ('NAMA BADAN', '{partnerName}'), ('[Nama Resmi Organisasi]', '{partnerName}')):
                if old in p.text:
                    replace_in_par(p, old, new)

    keep_table_together(st)   # signature block never splits across pages
    strip_highlight(d)
    fix_tag_fonts(d)
    fix_headers(d)
    leftover = [p.text for row in t.rows for c in row.cells for p in c.paragraphs if '[' in p.text]
    leftover += [p.text for row in st.rows for c in row.cells for p in c.paragraphs if '[' in p.text]
    assert not leftover, leftover
    out = os.path.join(OUT, 'loa_monetary.docx' if monetary else 'loa_nonmonetary.docx')
    d.save(out)
    print('ok', out)


# ---------- MoM ----------
def convert_mom():
    d = docx.Document(os.path.join(SRC, 'mom.docx'))
    strip_comments(d)
    ps = d.paragraphs
    i_title = find(ps, '(name)', 'Meeting')
    i_rec = find(ps, 'Recorded by')
    i_abs = find(ps, 'Abstract')
    # Large (26pt) empty lines around the title: drop one per extra title line so the cover stays on one page.
    big = [p for p in ps[:i_abs] if p.text == '' and 'w:val="52"' in p._p.xml]
    assert len(big) >= 3, len(big)
    for n, p in enumerate(big[:3]):
        wrap_loop(p, p, 'gap%d' % (n + 1))
    ps = d.paragraphs
    set_text(ps[find(ps, '(name)', 'Meeting')], '{meetingName}')
    set_text(ps[find(ps, 'Recorded by')+1], '{noteTakerName}')
    p = ps[find(ps, 'Meeting, (date)')]
    set_text(p, '{meetingName}, {dateEn}')
    for lab, tag in (('Building', 'building'), ('Conference Room', 'room'),
                     ('Conference Line', 'platform'), ('Web Address', 'link')):
        replace_in_par(ps[find(ps, lab)], '-', '{%s}' % tag)
    set_text(ps[find(ps, 'Day, date')], '{dayDateEn}')
    replace_in_par(ps[find(ps, 'Meeting Schedule Start')], '-', '{start}')
    replace_in_par(ps[find(ps, 'Meeting Schedule End')], '-', '{end}')
    i = find(ps, 'Point A')
    set_text(ps[i], '{.}')
    wrap_loop(ps[i], ps[i], 'results')
    ps = d.paragraphs
    delete(ps[find(ps, 'Point B')])
    ps = d.paragraphs
    delete(ps[find(ps, 'Point C')])
    ps = d.paragraphs
    p = ps[find(ps, 'signature bearers')]
    replace_in_par(p, '(date)', '{dateEn}')
    replace_in_par(p, '(place)', '{place}')

    # attendance table: keep header + one template row (row loop)
    t = d.tables[0]
    tmpl_row = t.rows[1]
    for row in list(t.rows)[2:]:
        row._tr.getparent().remove(row._tr)
    c0, c1, c2 = tmpl_row.cells
    set_text(c0.paragraphs[0], '{#attendees}{name}')
    set_text(c1.paragraphs[0], '{title}')
    set_text(c2.paragraphs[0], '{mark}{/attendees}')

    # agenda table
    t = d.tables[1]
    tmpl_row = t.rows[1]
    for row in list(t.rows)[2:]:
        row._tr.getparent().remove(row._tr)
    c0, c1, c2 = tmpl_row.cells
    set_text(c0.paragraphs[0], '{#agenda}{no}')
    set_text(c1.paragraphs[0], '{topic}')
    p = c2.paragraphs[0]
    set_text(p, '{.}')
    insert_before(p, '{#lines}')
    p_end = insert_after(p, '{/lines}')
    p_ag = insert_after(p_end, '{/agenda}')
    numpr = p_ag._p.find('.//' + qn('w:numPr'))
    if numpr is not None:
        numpr.getparent().remove(numpr)

    # signature table: photo goes ABOVE it (own paragraph); the table's top row becomes blank signing space
    t = d.tables[2]
    from docx.oxml import parse_xml
    W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    tr0 = t.rows[0]._tr
    tcs = tr0.findall(qn('w:tc'))
    proof_p = next(p for c in t.rows[0].cells for p in c.paragraphs if 'insert proof' in p.text)
    t._tbl.addprevious(proof_p._p)                       # move the photo paragraph out of the table
    proof_p = docx.text.paragraph.Paragraph(proof_p._p, proof_p._parent)
    set_text(proof_p, '{proofMarker}')
    proof_p.alignment = 1
    proof_p.paragraph_format.space_before = docx.shared.Pt(12)
    proof_p.paragraph_format.space_after = docx.shared.Pt(12)
    proof_p.paragraph_format.keep_with_next = True
    for tc in tcs:                                        # empty signing cells, one blank line each
        ps = tc.findall(qn('w:p'))
        for p in ps[1:]:
            tc.remove(p)
        if not ps:
            tc.append(parse_xml(f'<w:p {W}/>'))
    keep_table_together(t, first_row_height=1500)      # ~2.6 cm to sign in
    names = t.rows[1].cells
    roles = t.rows[2].cells
    for cell, tag in zip(names, ('sigHighestName', 'noteTakerName', 'sigRepName')):
        set_text(cell.paragraphs[0], '{%s}' % tag)
    for cell, tag in zip(roles, ('sigHighestRole', 'sigNoteTakerRole', 'sigRepRole')):
        set_text(cell.paragraphs[0], '{%s}' % tag)

    for sec in d.sections:
        for hdr in (sec.header, sec.first_page_header):
            for p in hdr.paragraphs:
                if p.text.startswith('Meeting Minutes of Meeting'):
                    replace_in_par(p, 'Meeting Minutes', '{meetingName} Minutes')
    strip_highlight(d)
    fix_headers(d)
    out = os.path.join(OUT, 'mom.docx')
    d.save(out)
    print('ok', out)


# ---------- Speaker LoA (voluntary / paid) ----------
def convert_speaker(name, paid):
    d = docx.Document(os.path.join(SRC, name))
    t = d.tables[0]

    def cell_with(c, *subs):
        for row in t.rows:
            cell = row.cells[c]
            if all(s in cell.text for s in subs):
                return cell
        raise AssertionError(f'cell {c} with {subs} not found')

    def sub_re(p, pattern, new):
        m = re.search(pattern, p.text)
        assert m, f'pattern {pattern!r} not in {p.text[:120]!r}'
        replace_in_par(p, m.group(0), new)

    # --- opening ---
    for c in (0, 1):
        ps = cell_with(c, '[NUMBER BY FGL]').paragraphs
        replace_in_par(ps[find(ps, 'PARTNER’S NAME')], 'PARTNER’S NAME', '{partnerNameUpper}')
        replace_in_par(ps[find(ps, '[NUMBER BY FGL]')], '[NUMBER BY FGL]', '{number}')
        if c == 0:
            p = ps[find(ps, 'Pada hari [HARI, TANGGAL')]
            sub_re(p, r'\[HARI, TANGGAL[^\]]*\],?\s*(penandatanganan\s+)?', '{signDateId} ')
            p = ps[find(ps, 'dalam hal ini diwakili oleh')]
            replace_in_par(p, 'Benintya Farrel Armaya', '{aiesecRep}')
            replace_in_par(p, 'Ketua External Relations', 'Ketua {aiesecDept}')
            p = ps[find(ps, 'Siti Nurbaya')]
            replace_in_par(p, 'Siti Nurbaya', '{partnerName}')
            addr = re.search(r'berkedudukan hukum di\s*(.*?), untuk selanjutnya', p.text).group(1)
            replace_in_par(p, addr, '{partnerAddress}')
            replace_in_par(p, 'berkedudukan hukum di', 'beralamat di')
        else:
            p = ps[find(ps, 'On this [DAY, DATE')]
            sub_re(p, r'\[DAY, DATE[^\]]*\]', '{signDateEn}')
            p = ps[find(ps, 'represented by')]
            replace_in_par(p, 'Benintya Farrel Armaya', '{aiesecRep}')
            replace_in_par(p, 'Local Head of External Relations', 'Local Head of {aiesecDept}')
            p = ps[find(ps, 'Siti Nurbaya')]
            replace_in_par(p, 'Siti Nurbaya', '{partnerName}')
            addr = re.search(r'having its legal domicile in\s*(.*?), hereinafter', p.text).group(1)
            replace_in_par(p, addr, '{partnerAddress}')
            replace_in_par(p, 'having its legal domicile in', 'residing at')

    # --- recitals: the event ---
    ps = cell_with(0, 'Bahwa PIHAK KEDUA adalah seorang individu').paragraphs
    sub_re(ps[find(ps, 'Bahwa PIHAK KEDUA adalah seorang individu')], r'(acara\s+“acara”|\[Nama Acara\])', 'acara {eventName}')
    ps = cell_with(1, 'SECOND PARTY is an individual').paragraphs
    sub_re(ps[find(ps, 'SECOND PARTY is an individual')], r'(“Event”|\[Event Name\])', '{eventName}')

    # --- Pasal 1 & 2 ---
    for c, nm, dt in ((0, '[NAMA ACARA]', '[TANGGAL ACARA]'), (1, '[EVENT NAME]', '[EVENT DATE]')):
        ps = cell_with(c, dt).paragraphs
        p = ps[find(ps, dt)]
        replace_in_par(p, nm, '{eventName}')
        replace_in_par(p, dt, '{eventDate%s}' % ('Id' if c == 0 else 'En'))
    for c, nm, labels in ((0, '[NAMA ACARA]', ('Tanggal', 'Waktu', 'Tempat')), (1, '[EVENT NAME]', ('Date', 'Time', 'Location'))):
        cell = cell_with(c, nm)
        ps = cell.paragraphs
        replace_in_par(ps[find(ps, nm)], nm, '{eventName}')
        lang = 'Id' if c == 0 else 'En'
        for lab, tag in zip(labels, ('eventDate' + lang, 'eventTime', 'eventPlace')):
            p = ps[find(ps, lab)]
            for r in reversed(p.runs):
                if r.text.strip() == '':
                    r.text = ''
                else:
                    break
            append_text(p, ' {%s}' % tag)

    # --- Pasal 3: what the First Party provides (+ the fee when paid) ---
    for c, marker, extra, lang in ((0, 'FASILITAS YG PIHAK PERTAMA', '[Tambahan klausul', 'id'), (1, 'FACILITIES THAT THE FIRST PARTY', '[Additional clauses', 'en')):
        cell = cell_with(c, marker)
        ps = cell.paragraphs
        delete(ps[find(ps, extra)])
        ps = cell.paragraphs
        p = ps[find(ps, marker)]
        set_text(p, '{%s}' % lang)
        wrap_loop(p, p, 'obl1')
        if paid:
            ps = cell.paragraphs
            if c == 0:
                p = ps[find(ps, 'berkewajiban untuk memberikan Pembayaran')]
                replace_in_par(p, 'RpXX.XXX,00 (nominal dalam tulisan)', 'Rp{amount},00 ({amountWordsId})')
            else:
                p = ps[find(ps, 'obligated to make a payment')]
                replace_in_par(p, 'IDR XX.XXX (amount in words)', 'IDR {amount} ({amountWordsEn})')

    # --- Pasal 4: the speaker's obligations (+ extra clauses) ---
    for c, marker, extra, lang, days in ((0, 'Partnership Survey', '[Tambahan klausul', 'id', 'XX hari'), (1, 'Partnership Survey', '[Additional clauses', 'en', 'XX days')):
        cell = cell_with(c, marker, extra)
        ps = cell.paragraphs
        p = ps[find(ps, days)]
        replace_in_par(p, days, ('{surveyId} hari' if c == 0 else '{surveyEn} days'))
        p = ps[find(ps, extra)]
        set_text(p, '{%s}' % lang)
        wrap_loop(p, p, 'obl2')

    # --- Pasal 5 (paid): payment ---
    if paid:
        ps = cell_with(0, 'PEMBAYARAN', '[BANK DETAILS]').paragraphs
        replace_in_par(ps[find(ps, 'RpXXX.XXX,00')], 'RpXXX.XXX,00', 'Rp{amount},00')
        bp = ps[find(ps, '[BANK DETAILS]')]
        set_text(bp, '{bankDetailsId}')
        bp.alignment = 0
        ps = cell_with(1, 'PAYMENT', '[BANK DETAILS]').paragraphs
        replace_in_par(ps[find(ps, 'IDR XXX.XXX')], 'IDR XXX.XXX', 'IDR {amount}')
        bp = ps[find(ps, '[BANK DETAILS]')]
        set_text(bp, '{bankDetailsEn}')
        bp.alignment = 0

    # --- Agreement period ---
    ps = cell_with(0, 'Jangka waktu Surat Perjanjian ini berlaku').paragraphs
    p = ps[find(ps, 'Jangka waktu Surat Perjanjian ini berlaku')]
    replace_in_par(p, '1 (satu) tahun', '{durationId}')
    dates = re.findall(r'\d{1,2} \w+ \d{4}', p.text)
    replace_in_par(p, dates[0], '{startId}'); replace_in_par(p, dates[1], '{endId}')
    ps = cell_with(1, 'is valid for a period of').paragraphs
    p = ps[find(ps, 'is valid for a period of')]
    replace_in_par(p, '1 (one) year', '{durationEn}')
    dates = re.findall(r'\d{1,2}(?:st|nd|rd|th)? \w+ \d{4}', p.text)
    replace_in_par(p, dates[0], '{startEn}'); replace_in_par(p, dates[1], '{endEn}')

    # --- Coordinator ---
    for c, labels, second, title in ((0, ('Nama', 'Jabatan', 'Telp/fax', 'Email', 'Alamat'), 'PIHAK KEDUA menunjuk', 'Ketua External Relations'),
                                     (1, ('Name', 'Position', 'Telp/fax', 'Email', 'Address'), 'SECOND PARTY designates', 'Local Head of External Relations')):
        cell = cell_with(c, second)
        ps = cell.paragraphs
        replace_in_par(ps[find(ps, 'Benintya Farrel Armaya')], 'Benintya Farrel Armaya', '{aiesecRep}')
        p = ps[find(ps, title)]
        replace_in_par(p, title, title.replace('External Relations', '{aiesecDept}'))
        replace_in_par(ps[find(ps, '+62 812 2262 4750')], '+62 812 2262 4750', '{aiesecPhone}')
        p = ps[find(ps, 'benintyaa@gmail.com')]
        for h in list(p._p.findall(qn('w:hyperlink'))):   # the e-mail is a link: drop it, write the blank
            p._p.remove(h)
        for r in reversed(p.runs):
            if r.text.strip() == '':
                r.text = ''
            else:
                break
        append_text(p, ' {aiesecEmail}')
        i2 = find(ps, second)
        lang = 'Id' if c == 0 else 'En'
        for lab, tag in zip(labels, ('coordName', 'coordTitle' + lang, 'coordPhone', 'coordEmail', 'coordAddress')):
            p = ps[find(ps, lab, start=i2 + 1)]
            for r in reversed(p.runs):
                if r.text.strip() == '' and r.text != '\t':
                    r.text = ''
                else:
                    break
            append_text(p, ' {%s}' % tag if not p.text.endswith(' ') else '{%s}' % tag)

    # --- Signatures ---
    st = d.tables[1]
    for cell in (c for row in st.rows for c in row.cells):
        for p in cell.paragraphs:
            for old, new in (('Benintya Farrel Armaya', '{aiesecRep}'), ('Local Head of External Relations', 'Local Head of {aiesecDept}'),
                             ('[Full Name]', '{partnerRep}'), ('[Nama Lengkap]', '{partnerRep}'), ('[Role]', '{partnerRepTitleEn}'),
                             ('[NAMA BADAN]', '{partnerOrg}'), ('[Nama Badan]', '{partnerOrg}')):
                if old in p.text:
                    replace_in_par(p, old, new)

    keep_table_together(st)
    strip_highlight(d)
    strip_comments(d)
    fix_tag_fonts(d)
    fix_headers(d)
    leftover = [p.text for row in t.rows for c in row.cells for p in c.paragraphs if re.search(r'\[|XX', p.text)]
    leftover += [p.text for row in st.rows for c in row.cells for p in c.paragraphs if '[' in p.text]
    assert not leftover, leftover
    out = os.path.join(OUT, 'loa_speaker_paid.docx' if paid else 'loa_speaker_vol.docx')
    d.save(out)
    print('ok', out)


if os.environ.get('ONLY') == 'speaker':
    convert_speaker('speaker_vol.docx', False)
    convert_speaker('speaker_paid.docx', True)
    sys.exit(0)

convert_loa('loa_mon.docx', True)
convert_loa('loa_non.docx', False)
convert_mom()
