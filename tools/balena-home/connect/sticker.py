"""Generate one private activation sticker from an existing invitation, offline."""
import os
import re
import sys
from pathlib import Path

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas


def sticker(source):
    raw = source.read_text(encoding="ascii").strip()
    if not re.fullmatch(r"(?:[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-){3}[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}", raw):
        raise SystemExit("Keine gültige Einmalcode-Datei.")
    target = source.with_suffix(".pdf")
    os.umask(0o077)
    with target.open("xb") as output:
        pdf = Canvas(output, pagesize=A4)
        pdf.setTitle("Hallo Inge | QR-Aufkleber")
        pdf.setAuthor("Hallo Inge")
        pdf.translate(18 * mm, A4[1] - 68 * mm)
        ink, green, muted = map(HexColor, ("#143b35", "#12594e", "#46605b"))

        def text(x, y, value, size, font="Helvetica", color=ink):
            pdf.setFillColor(color)
            pdf.setFont(font, size)
            pdf.drawString(x * mm, y * mm, value)

        # 90 × 50 mm cut marks outside the sticker. Keep all four quiet zones.
        pdf.setLineWidth(0.45)
        pdf.setStrokeColor(muted)
        for x, dx in ((0, -1), (90, 1)):
            for y, dy in ((0, -1), (50, 1)):
                pdf.line((x + dx) * mm, y * mm, (x + 4 * dx) * mm, y * mm)
                pdf.line(x * mm, (y + dy) * mm, x * mm, (y + 4 * dy) * mm)
        pdf.setFillColor(HexColor("#edf4e7"))
        pdf.roundRect(44 * mm, 3 * mm, 43 * mm, 44 * mm, 3 * mm, fill=1, stroke=0)
        qr = Drawing(42 * mm, 42 * mm)
        qr.add(QrCodeWidget("INGE:1:" + raw.replace("-", ""), barLevel="Q",
                            barWidth=42 * mm, barHeight=42 * mm, barBorder=4))
        renderPDF.draw(qr, pdf, 1 * mm, 4 * mm)
        text(47, 39, "Hallo Inge", 15, "Helvetica-Bold", green)
        text(47, 32, "Fernzugriff einrichten", 9.5, "Helvetica-Bold")
        text(47, 26, "Am Tablet auf", 9)
        text(47, 22, "„QR-Aufkleber scannen“", 9, "Helvetica-Bold")
        text(47, 18, "tippen.", 9)
        text(47, 11.5, "Einmalcode zur Eingabe", 7.5, color=muted)
        text(47, 6.8, raw, 9.2, "Courier-Bold")
        text(0, -14, "Privat aufbewahren", 12, "Helvetica-Bold", green)
        text(0, -21, "Dieser Aufkleber schaltet ein einziges Tablet frei. Gib ihn nur an die vorgesehene Person weiter.", 10)
        text(0, -27, "Drucke die Seite in Originalgröße und schneide den Aufkleber an den Markierungen aus (90 × 50 mm).", 10)
        text(0, -33, "Zeige ihn der Tablet-Kamera. Den nächsten QR-Code auf dem Tablet scannst du mit dem Handy.", 10)
        pdf.save()
    print(target)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Aufruf: python3 sticker.py /Pfad/Einmalcode-XXXXXXXX.txt")
    sticker(Path(sys.argv[1]))
