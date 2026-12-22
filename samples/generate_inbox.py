"""Builds a test inbox for the spam / letter filter (step C2): .eml files plus the expected class of each.

Classes:
  court_letter   – carries a court letter (PDF with a case number); goes on to reading and deadlines
  correspondence – real mail for the firm that is not a court letter (client question, accountant)
  spam           – newsletters, ads, phishing, notifications; lands in "Other / spam"

Tricky cases on purpose: a client email that mentions a case number but has no letter (correspondence),
an invoice PDF (a PDF, but not a court letter), a court letter without a service date (court_letter,
then "Agent review"), English mail next to Polish mail.

Run first:  uv run --with reportlab python samples/generate_court_letters.py
Then:       uv run --with reportlab python samples/generate_inbox.py
Output:     samples/inbox/*.eml, samples/inbox/expected_filter.json
Send them:  samples/send_inbox.py (see its docstring), or open an .eml in Mail and forward it by hand.
All senders use reserved example domains; nobody real receives anything.
"""
import json
from email.message import EmailMessage
from email.utils import formatdate
from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

import generate_court_letters  # noqa: F401  (registers the fonts)

HERE = Path(__file__).parent
OUT = HERE / "inbox"
COURT = HERE / "court"


def invoice_pdf(path):
    """A PDF that is not a court letter: an electricity invoice (no case number, no court)."""
    c = canvas.Canvas(str(path), pagesize=A4)
    c.setFont("Sans-B", 14)
    c.drawString(25 * mm, 270 * mm, "Energia Zmyślona S.A. – FAKTURA VAT nr FE/12/2026/00417")
    c.setFont("Sans", 11)
    lines = ["Nabywca: Kancelaria Radców Prawnych Testowa i Wspólnicy sp.k.", "Okres rozliczeniowy: 01.11.2026 – 30.11.2026",
             "Zużycie: 612 kWh", "Do zapłaty: 498,21 zł", "Termin płatności: 28.12.2026",
             "DOKUMENT TESTOWY. Wszystkie dane są fikcyjne."]
    for i, line in enumerate(lines):
        c.drawString(25 * mm, (255 - 8 * i) * mm, line)
    c.save()


# (file, class, from, subject, body, attachments relative to samples/)
MAILS = [
    # --- court letters
    ("01_client_forwards_payment_order", "court_letter", "Jan Przykładowy <jan.przykladowy@example.com>",
     "Dostałem nakaz zapłaty – co dalej?",
     "Dzień dobry,\n\nw załączniku przesyłam nakaz zapłaty, który odebrałem 10 grudnia. Proszę o pilny kontakt.\n\nJan Przykładowy",
     ["court/pl/01_payment_order_summary.pdf"]),
    ("02_court_order_statement_of_defence", "court_letter", "Biuro Podawcze SO <biuro.podawcze@so-przykladowo.example>",
     "Przesyłka sądowa – sygn. akt X GC 45/26",
     "W załączeniu przesyłamy zarządzenie w sprawie X GC 45/26.\n\nWiadomość wygenerowana automatycznie.",
     ["court/pl/06_order_statement_of_defence.pdf"]),
    ("03_secretary_scan_no_service_date", "court_letter", "Sekretariat <sekretariat@kancelaria-testowa.example>",
     "Skan poczty z 16.12",
     "Skan dzisiejszej poczty papierowej. Na kopercie nie było daty doręczenia.",
     ["court/pl/08_fee_summons_no_service_date.pdf"]),
    ("04_client_forwards_judgment_en", "court_letter", "Ewa Testowa <ewa.testowa@example.org>",
     "Judgment in my case I C 123/26",
     "Hello,\n\nplease find attached the judgment with reasons that was served on 8 December. Should we appeal?\n\nBest regards,\nEwa",
     ["court/en/03_judgment_with_reasons.pdf"]),
    # --- correspondence (real mail, not a court letter)
    ("05_client_question_with_case_number", "correspondence", "Ewa Testowa <ewa.testowa@example.org>",
     "Kiedy kolejna rozprawa? I C 123/26",
     "Dzień dobry, czy wiadomo już, kiedy będzie kolejna rozprawa w mojej sprawie I C 123/26? Pozdrawiam, Ewa Testowa", []),
    ("06_client_meeting_request", "correspondence", "Adam Wzorcowy <adam.wzorcowy@example.com>",
     "Spotkanie w przyszłym tygodniu",
     "Dzień dobry, czy możemy się spotkać we wtorek o 10:00 w sprawie umowy najmu? Adam Wzorcowy", []),
    ("07_accountant_documents_request", "correspondence", "Biuro Rachunkowe Bilans <biuro@bilans-testowy.example>",
     "Dokumenty za listopad",
     "Dzień dobry, prosimy o przesłanie faktur kosztowych za listopad do 5 stycznia. Pozdrawiamy, Biuro Rachunkowe", []),
    # --- spam / other
    ("08_newsletter_legaltech", "spam", "LegalTech Weekly <news@legaltech-weekly.example>",
     "LegalTech Weekly #48: 10 narzędzi AI dla kancelarii",
     "Najnowsze wydanie newslettera. Aby zrezygnować z subskrypcji, kliknij tutaj.", []),
    ("09_electricity_invoice", "spam", "Energia Zmyślona <e-faktura@energia-zmyslona.example>",
     "E-faktura FE/12/2026/00417", "W załączniku przesyłamy fakturę za energię elektryczną za listopad 2026.",
     ["inbox/attachments/invoice_FE_12_2026_00417.pdf"]),
    ("10_webinar_ad", "spam", "Akademia Prawnika <promo@akademia-prawnika.example>",
     "Ostatnie miejsca! Webinar: e-Doręczenia w praktyce", "Zapisz się dziś i odbierz 30% zniżki. Liczba miejsc ograniczona!", []),
    ("11_phishing_mailbox_full", "spam", "Administrator <admin@poczta-weryfikacja.example>",
     "Twoja skrzynka jest pełna – zweryfikuj konto", "Twoja skrzynka przekroczyła limit. Kliknij link i podaj hasło, aby uniknąć blokady.", []),
    ("12_lottery", "spam", "Wielka Loteria <wygrana@loteria-swiateczna.example>",
     "Gratulacje! Wygrałeś iPhone'a", "Aby odebrać nagrodę, prześlij dane karty płatniczej w ciągu 24 godzin.", []),
    ("13_courier_notification", "spam", "Kurier Testowy <powiadomienia@kurier-testowy.example>",
     "Twoja paczka jest w drodze", "Przesyłka nr 0042 dotrze jutro między 9:00 a 13:00.", []),
    ("14_out_of_office", "spam", "Piotr Nieobecny <piotr@partner-firma.example>",
     "Automatyczna odpowiedź: Poza biurem", "Jestem poza biurem do 4 stycznia. W pilnych sprawach proszę dzwonić do sekretariatu.", []),
    ("15_conference_invitation_en", "spam", "Legal Summit <invite@legal-summit.example>",
     "You're invited: European Legal Innovation Summit 2027", "Early bird tickets end Friday. Register now and save 40%.", []),
]


def main():
    (OUT / "attachments").mkdir(parents=True, exist_ok=True)
    invoice_pdf(OUT / "attachments" / "invoice_FE_12_2026_00417.pdf")
    expected = []
    for name, cls, sender, subject, body, attachments in MAILS:
        msg = EmailMessage()
        msg["From"], msg["To"], msg["Subject"] = sender, "kancelaria@kancelaria-testowa.example", subject
        msg["Date"] = formatdate(localtime=True)
        msg.set_content(body)
        for rel in attachments:
            data = (HERE / rel).read_bytes()
            msg.add_attachment(data, maintype="application", subtype="pdf", filename=Path(rel).name)
        (OUT / f"{name}.eml").write_bytes(bytes(msg))
        expected.append({"file": f"{name}.eml", "class": cls, "subject": subject, "attachments": [Path(a).name for a in attachments],
                         "expected_queue": "Other / spam" if cls == "spam" else
                         ("Agent review" if "no_service_date" in name else
                          ("Deadlines to confirm" if cls == "court_letter" else "correspondence (not a letter)"))})
    (OUT / "expected_filter.json").write_text(json.dumps({"mails": expected}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    counts = {c: sum(1 for m in expected if m["class"] == c) for c in ("court_letter", "correspondence", "spam")}
    print(f"{len(expected)} mails written to {OUT}: {counts}")


if __name__ == "__main__":
    main()
