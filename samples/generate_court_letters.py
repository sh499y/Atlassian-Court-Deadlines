"""Generates fictional court letters (PL + EN) with a case number, a court and a service date,
plus the expected answers the app must reproduce (type, case number, service date, deadline, basis).

All PDFs have a text layer (the app reads text, OCR is out of scope). One letter has no service date
on purpose: the app must ask instead of guessing.

The deadlines in expected_answers.json are computed here by a small, independent implementation
of the counting rules (art. 165 KPC -> art. 111-115 KC), so they double as a cross-check for the
app's JavaScript calculator (step D5).

Run: uv run --with reportlab python samples/generate_court_letters.py
Output: samples/court/pl/*.pdf, samples/court/en/*.pdf, samples/court/expected_answers.json
"""
import json
from datetime import date, timedelta
from pathlib import Path

from reportlab.lib.enums import TA_CENTER, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

OUT = Path(__file__).parent / "court"

# ---------------------------------------------------------------- fonts (Polish characters needed)
FONT_SETS = [  # (family, regular, bold): macOS first, then Linux
    ("Serif", "/System/Library/Fonts/Supplemental/Times New Roman.ttf", "/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf"),
    ("Sans", "/System/Library/Fonts/Supplemental/Arial.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"),
    ("Serif", "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"),
    ("Sans", "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
]
for family, regular, bold in FONT_SETS:
    if family in pdfmetrics.getRegisteredFontNames() or not Path(regular).exists():
        continue
    pdfmetrics.registerFont(TTFont(family, regular))
    pdfmetrics.registerFont(TTFont(family + "-B", bold))
    pdfmetrics.registerFontFamily(family, normal=family, bold=family + "-B", italic=family, boldItalic=family + "-B")

# ---------------------------------------------------------------- deadline counting (reference implementation)
HOLIDAYS = {  # Polish public holidays 2026-2027 (Christmas Eve is a day off since 2025)
    "2026-01-01": "New Year's Day", "2026-01-06": "Epiphany", "2026-04-05": "Easter Sunday", "2026-04-06": "Easter Monday",
    "2026-05-01": "Labour Day", "2026-05-03": "Constitution Day", "2026-05-24": "Pentecost", "2026-06-04": "Corpus Christi",
    "2026-08-15": "Assumption Day", "2026-11-01": "All Saints' Day", "2026-11-11": "Independence Day",
    "2026-12-24": "Christmas Eve", "2026-12-25": "Christmas Day", "2026-12-26": "Second Day of Christmas",
    "2027-01-01": "New Year's Day", "2027-01-06": "Epiphany", "2027-03-28": "Easter Sunday", "2027-03-29": "Easter Monday",
    "2027-05-01": "Labour Day", "2027-05-03": "Constitution Day", "2027-05-16": "Pentecost", "2027-05-27": "Corpus Christi",
    "2027-08-15": "Assumption Day", "2027-11-01": "All Saints' Day", "2027-11-11": "Independence Day",
    "2027-12-24": "Christmas Eve", "2027-12-25": "Christmas Day", "2027-12-26": "Second Day of Christmas",
}
DOW = "Mon Tue Wed Thu Fri Sat Sun".split()


def fmt(d):
    return f"{d.isoformat()} ({DOW[d.weekday()]})"


def compute_deadline(start, amount, unit):
    """Returns (deadline, steps). unit: 'days' | 'weeks' | 'months'."""
    if unit == "days":  # the day of service is not counted (art. 111 par. 2 KC)
        end = start + timedelta(days=amount)
    elif unit == "weeks":  # ends on the same weekday (art. 112 KC)
        end = start + timedelta(weeks=amount)
    else:  # months: same day number, or the last day of the month (art. 112 KC)
        m = start.month - 1 + amount
        y, m = start.year + m // 12, m % 12 + 1
        nxt = date(y + (m == 12), m % 12 + 1, 1)
        end = min(date(y, m, start.day), nxt - timedelta(days=1)) if start.day > 28 else date(y, m, start.day)
    steps = [f"{fmt(start)} + {amount} {unit} = {fmt(end)}"]
    while end.weekday() >= 5 or end.isoformat() in HOLIDAYS:  # art. 115 KC
        why = HOLIDAYS.get(end.isoformat()) or ("Saturday" if end.weekday() == 5 else "Sunday")
        steps.append(f"{fmt(end)} is {why} -> next day")
        end += timedelta(days=1)
    steps.append(f"deadline: {fmt(end)}")
    return end, steps


# ---------------------------------------------------------------- the letters
FIRM_PL = "Kancelaria Radców Prawnych Testowa i Wspólnicy sp.k.<br/>ul. Paragrafowa 7<br/>00-000 Przykładowo"
FIRM_EN = "Testowa &amp; Partners Law Firm<br/>7 Paragraph Street<br/>00-000 Exampleton"

COURTS = {
    "sr1": ("Sąd Rejonowy w Przykładowie", "I Wydział Cywilny", "District Court in Exampleton", "1st Civil Division"),
    "sr2": ("Sąd Rejonowy w Przykładowie", "II Wydział Cywilny", "District Court in Exampleton", "2nd Civil Division"),
    "sr5": ("Sąd Rejonowy w Przykładowie", "V Wydział Gospodarczy", "District Court in Exampleton", "5th Commercial Division"),
    "so10": ("Sąd Okręgowy w Przykładowie", "X Wydział Gospodarczy", "Regional Court in Exampleton", "10th Commercial Division"),
}

# Each letter: id, court, case number, issue date, service date (None = no stamp), rule, period, texts.
# `period_pl` / `period_en` must appear verbatim in the body: they are the "source quote" for the deadline.
LETTERS = [
    dict(id="01_payment_order_summary", court="sr1", case="I Nc 77/26", issued="2026-11-30", served="2026-12-10",
         type="payment_order_summary", action="statement of opposition (sprzeciw)", basis="art. 505 KPC", amount=2, unit="weeks",
         title_pl="NAKAZ ZAPŁATY<br/>W POSTĘPOWANIU UPOMINAWCZYM", title_en="PAYMENT ORDER<br/>IN SUMMARY (WRIT OF PAYMENT) PROCEEDINGS",
         body_pl=["Sąd, po rozpoznaniu sprawy z powództwa <b>Pożyczki Wymyślone sp. z o.o.</b> przeciwko <b>Janowi Przykładowemu</b> "
                  "o zapłatę, nakazuje pozwanemu, aby zapłacił powodowi kwotę <b>6 480,00 zł</b> wraz z odsetkami ustawowymi za opóźnienie "
                  "oraz kosztami procesu w kwocie <b>917,00 zł</b>."],
         period_pl="w terminie dwóch tygodni od dnia doręczenia",
         after_pl="Pozwany powinien zaspokoić roszczenie {p} nakazu albo w tym terminie wnieść sprzeciw do tutejszego Sądu.",
         body_en=["Having examined the claim of <b>Fictional Loans Ltd</b> against <b>Jan Przykładowy</b> for payment, the Court orders "
                  "the defendant to pay the claimant <b>PLN 6,480.00</b> with statutory interest for delay and costs of <b>PLN 917.00</b>."],
         period_en="within two weeks from the date of service",
         after_en="The defendant shall satisfy the claim {p} of this order or, within that time, file a statement of opposition with this Court."),
    dict(id="02_payment_order_writ", court="sr5", case="V GNc 310/26", issued="2026-11-26", served="2026-12-07",
         type="payment_order_writ", action="objections (zarzuty)", basis="art. 493 KPC", amount=2, unit="weeks",
         title_pl="NAKAZ ZAPŁATY<br/>W POSTĘPOWANIU NAKAZOWYM", title_en="PAYMENT ORDER<br/>IN ORDER-FOR-PAYMENT PROCEEDINGS",
         body_pl=["Sąd, na podstawie weksla przedstawionego przez powoda <b>Hurtownia Zmyślona S.A.</b>, nakazuje pozwanej "
                  "<b>Piekarni Testowej sp. z o.o.</b> zapłatę kwoty <b>24 150,00 zł</b> wraz z odsetkami."],
         period_pl="w terminie dwóch tygodni od dnia doręczenia",
         after_pl="Pozwana powinna zapłacić powyższą kwotę {p} nakazu albo w tym terminie wnieść zarzuty.",
         body_en=["On the basis of the promissory note presented by the claimant <b>Imaginary Wholesale plc</b>, the Court orders the "
                  "defendant <b>Test Bakery Ltd</b> to pay <b>PLN 24,150.00</b> with interest."],
         period_en="within two weeks from the date of service",
         after_en="The defendant shall pay the above amount {p} of this order or, within that time, file objections."),
    dict(id="03_judgment_with_reasons", court="sr1", case="I C 123/26", issued="2026-12-01", served="2026-12-08",
         type="judgment_with_reasons", action="appeal (apelacja)", basis="art. 369 KPC", amount=2, unit="weeks",
         title_pl="ODPIS WYROKU<br/>WRAZ Z UZASADNIENIEM", title_en="COPY OF THE JUDGMENT<br/>WITH WRITTEN REASONS",
         body_pl=["Sąd doręcza odpis wyroku z dnia 17 listopada 2026 r. wraz z uzasadnieniem w sprawie z powództwa "
                  "<b>Ewy Testowej</b> przeciwko <b>Spółdzielni Mieszkaniowej Wzorcowej</b> o zapłatę."],
         period_pl="w terminie dwóch tygodni od dnia doręczenia",
         after_pl="Pouczenie: apelację wnosi się do sądu, który wydał wyrok, {p} stronie wyroku z uzasadnieniem.",
         body_en=["The Court serves a copy of the judgment of 17 November 2026 with written reasons in the case brought by "
                  "<b>Ewa Testowa</b> against <b>Model Housing Cooperative</b> for payment."],
         period_en="within two weeks from the date of service",
         after_en="Instruction: an appeal is filed with the court that issued the judgment {p} of the judgment with reasons."),
    dict(id="04_decision_with_reasons", court="sr2", case="II Ns 58/26", issued="2026-12-09", served="2026-12-15",
         type="decision_with_reasons", action="complaint (zażalenie)", basis="art. 394 KPC", amount=1, unit="weeks",
         title_pl="POSTANOWIENIE<br/>WRAZ Z UZASADNIENIEM", title_en="DECISION<br/>WITH WRITTEN REASONS",
         body_pl=["Sąd doręcza odpis postanowienia z dnia 2 grudnia 2026 r. o oddaleniu wniosku o zabezpieczenie "
                  "wraz z uzasadnieniem, w sprawie z wniosku <b>Adama Wzorcowego</b>."],
         period_pl="w terminie tygodnia od dnia doręczenia",
         after_pl="Pouczenie: na postanowienie przysługuje zażalenie, które wnosi się {p} postanowienia z uzasadnieniem.",
         body_en=["The Court serves a copy of the decision of 2 December 2026 dismissing the application for interim relief, "
                  "with written reasons, in the case brought by <b>Adam Wzorcowy</b>."],
         period_en="within one week from the date of service",
         after_en="Instruction: a complaint against the decision may be filed {p} of the decision with reasons."),
    dict(id="05_summons_remedy_defects", court="sr1", case="I C 412/26", issued="2026-12-08", served="2026-12-14",
         type="summons_remedy_defects", action="remedy formal defects", basis="art. 130 KPC", amount=7, unit="days",
         title_pl="WEZWANIE<br/>DO USUNIĘCIA BRAKÓW FORMALNYCH", title_en="SUMMONS<br/>TO REMEDY FORMAL DEFECTS",
         body_pl=["W sprawie z powództwa <b>Marka Fikcyjnego</b> przeciwko <b>Zakładowi Usług Testowych</b> wzywa się pełnomocnika "
                  "powoda do usunięcia braków formalnych pozwu przez złożenie dowodu doręczenia odpisu pozwu pozwanemu."],
         period_pl="w terminie 7 dni od dnia doręczenia",
         after_pl="Braki należy usunąć {p} niniejszego wezwania pod rygorem zwrotu pozwu.",
         body_en=["In the case brought by <b>Marek Fikcyjny</b> against <b>Test Services Co.</b>, the claimant's attorney is summoned "
                  "to remedy formal defects of the statement of claim by filing proof that a copy was served on the defendant."],
         period_en="within 7 days from the date of service",
         after_en="The defects must be remedied {p} of this summons, failing which the statement of claim will be returned."),
    dict(id="06_order_statement_of_defence", court="so10", case="X GC 45/26", issued="2026-11-25", served="2026-12-02",
         type="order_statement_of_defence", action="statement of defence", basis="art. 205(3) KPC", amount=21, unit="days",
         title_pl="ZARZĄDZENIE<br/>ZOBOWIĄZANIE DO ZŁOŻENIA ODPOWIEDZI NA POZEW",
         title_en="ORDER<br/>TO FILE A STATEMENT OF DEFENCE",
         body_pl=["W sprawie z powództwa <b>Budimex Przykładowy S.A.</b> przeciwko <b>Testbud sp. z o.o.</b> o zapłatę kwoty "
                  "<b>182 000,00 zł</b> Przewodniczący doręcza odpis pozwu i zobowiązuje pozwaną do złożenia odpowiedzi na pozew."],
         period_pl="w terminie 21 dni od dnia doręczenia",
         after_pl="Odpowiedź na pozew należy złożyć {p} niniejszego zarządzenia.",
         body_en=["In the case brought by <b>Example Construction plc</b> against <b>Testbud Ltd</b> for payment of "
                  "<b>PLN 182,000.00</b>, the Presiding Judge serves a copy of the statement of claim and orders the defendant to file a statement of defence."],
         period_en="within 21 days from the date of service",
         after_en="The statement of defence must be filed {p} of this order."),
    dict(id="07_judgment_new_year", court="sr1", case="I C 98/26", issued="2026-12-11", served="2026-12-18",
         type="judgment_with_reasons", action="appeal (apelacja)", basis="art. 369 KPC", amount=2, unit="weeks",
         title_pl="ODPIS WYROKU<br/>WRAZ Z UZASADNIENIEM", title_en="COPY OF THE JUDGMENT<br/>WITH WRITTEN REASONS",
         body_pl=["Sąd doręcza odpis wyroku z dnia 30 listopada 2026 r. wraz z uzasadnieniem w sprawie z powództwa "
                  "<b>Karoliny Próbnej</b> przeciwko <b>Ubezpieczenia Wymyślone S.A.</b> o odszkodowanie."],
         period_pl="w terminie dwóch tygodni od dnia doręczenia",
         after_pl="Pouczenie: apelację wnosi się do sądu, który wydał wyrok, {p} stronie wyroku z uzasadnieniem.",
         body_en=["The Court serves a copy of the judgment of 30 November 2026 with written reasons in the case brought by "
                  "<b>Karolina Próbna</b> against <b>Imaginary Insurance plc</b> for damages."],
         period_en="within two weeks from the date of service",
         after_en="Instruction: an appeal is filed with the court that issued the judgment {p} of the judgment with reasons."),
    dict(id="08_fee_summons_no_service_date", court="sr1", case="I C 300/26", issued="2026-12-10", served=None,
         type="summons_pay_court_fee", action="pay the court fee", basis="art. 130 KPC", amount=7, unit="days",
         title_pl="WEZWANIE<br/>DO UISZCZENIA OPŁATY SĄDOWEJ", title_en="SUMMONS<br/>TO PAY THE COURT FEE",
         body_pl=["W sprawie z powództwa <b>Tomasza Testowego</b> przeciwko <b>Gminie Przykładowo</b> wzywa się powoda do "
                  "uiszczenia opłaty od pozwu w kwocie <b>750,00 zł</b>."],
         period_pl="w terminie 7 dni od dnia doręczenia",
         after_pl="Opłatę należy uiścić {p} niniejszego wezwania pod rygorem zwrotu pozwu.",
         body_en=["In the case brought by <b>Tomasz Testowy</b> against <b>Exampleton Municipality</b>, the claimant is summoned to "
                  "pay the court fee on the statement of claim of <b>PLN 750.00</b>."],
         period_en="within 7 days from the date of service",
         after_en="The fee must be paid {p} of this summons, failing which the statement of claim will be returned."),
]

MONTHS_PL = "stycznia lutego marca kwietnia maja czerwca lipca sierpnia września października listopada grudnia".split()
MONTHS_EN = "January February March April May June July August September October November December".split()


def dmy(iso):
    return ".".join(reversed(iso.split("-")))


def long_date(iso, lang):
    y, m, d = (int(x) for x in iso.split("-"))
    return f"{d} {MONTHS_PL[m - 1]} {y} r." if lang == "pl" else f"{d} {MONTHS_EN[m - 1]} {y}"


def render(letter, lang, path):
    court, division = COURTS[letter["court"]][:2] if lang == "pl" else COURTS[letter["court"]][2:]
    st = ParagraphStyle("t", fontName="Serif", fontSize=11, leading=16, spaceAfter=9)
    right = ParagraphStyle("r", parent=st, alignment=TA_RIGHT)
    head = ParagraphStyle("h", parent=st, fontName="Serif-B", fontSize=13.5, leading=18, alignment=TA_CENTER, spaceBefore=14, spaceAfter=14)
    stamp_word = "DORĘCZONO" if lang == "pl" else "SERVED"
    footer = ("DOKUMENT TESTOWY. Wszystkie osoby, firmy, sądy i kwoty są fikcyjne." if lang == "pl"
              else "TEST DOCUMENT. All people, companies, courts and amounts are fictional.")

    def page(c, _):
        c.saveState()
        c.setFont("Sans", 8)
        c.drawCentredString(A4[0] / 2, 12 * mm, footer)
        if letter["served"]:  # the incoming-mail stamp with the service date
            c.translate(26 * mm, 221 * mm)
            c.rotate(4)
            c.rect(0, 0, 54 * mm, 16 * mm)
            c.setFont("Sans-B", 10)
            c.drawCentredString(27 * mm, 9.5 * mm, stamp_word)
            c.drawCentredString(27 * mm, 4 * mm, dmy(letter["served"]))
        c.restoreState()

    place = "Przykładowo" if lang == "pl" else "Exampleton"
    case_label = "Sygn. akt" if lang == "pl" else "Case no."
    period = letter[f"period_{lang}"]
    el = [Paragraph(f"{place}, {long_date(letter['issued'], lang)}", right),
          Paragraph(f"<b>{court}</b><br/>{division}<br/>ul. Sądowa 2, 00-000 {place}", st),
          Paragraph(f"{case_label}: <b>{letter['case']}</b>", st),
          Spacer(1, 8 * mm),
          Paragraph(FIRM_PL if lang == "pl" else FIRM_EN, ParagraphStyle("a", parent=st, leftIndent=95 * mm)),
          Paragraph(letter[f"title_{lang}"], head)]
    el += [Paragraph(t, st) for t in letter[f"body_{lang}"]]
    el.append(Paragraph(letter[f"after_{lang}"].format(p=f"<b>{period}</b>"), st))
    el += [Spacer(1, 12 * mm), Paragraph("(podpis nieczytelny)" if lang == "pl" else "(illegible signature)", right)]
    SimpleDocTemplate(str(path), pagesize=A4, leftMargin=24 * mm, rightMargin=24 * mm, topMargin=20 * mm, bottomMargin=22 * mm,
                      title=letter["id"], author="Test data").build(el, onFirstPage=page, onLaterPages=page)


def expected(letter):
    pl_court, pl_div, en_court, en_div = COURTS[letter["court"]]
    out = {
        "id": letter["id"], "files": {"pl": f"pl/{letter['id']}.pdf", "en": f"en/{letter['id']}.pdf"},
        "letter_type": letter["type"], "case_number": letter["case"],
        "court": {"pl": f"{pl_court}, {pl_div}", "en": f"{en_court}, {en_div}"},
        "service_date": letter["served"],
        "service_quote": {"pl": f"DORĘCZONO {dmy(letter['served'])}", "en": f"SERVED {dmy(letter['served'])}"} if letter["served"] else None,
        "action": letter["action"], "legal_basis": letter["basis"],
        "period": {"amount": letter["amount"], "unit": letter["unit"]},
        "period_quote": {"pl": letter["period_pl"], "en": letter["period_en"]},
    }
    if letter["served"]:
        deadline, steps = compute_deadline(date.fromisoformat(letter["served"]), letter["amount"], letter["unit"])
        out.update(deadline=deadline.isoformat(), steps=steps, expected_queue="Deadlines to confirm")
    else:
        out.update(deadline=None, steps=[], expected_queue="Agent review",
                   note="No service date in the letter: the app must ask, not guess.")
    return out


def main():
    for lang in ("pl", "en"):
        (OUT / lang).mkdir(parents=True, exist_ok=True)
        for letter in LETTERS:
            render(letter, lang, OUT / lang / f"{letter['id']}.pdf")
    answers = {"generated_by": "samples/generate_court_letters.py",
               "holidays_used": HOLIDAYS, "letters": [expected(x) for x in LETTERS]}
    (OUT / "expected_answers.json").write_text(json.dumps(answers, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for a in answers["letters"]:
        print(f"{a['id']:34} {a['case_number']:13} served {a['service_date'] or '—':10} -> {a['deadline'] or 'ASK'}")


if __name__ == "__main__":
    main()
