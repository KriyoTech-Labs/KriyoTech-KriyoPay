"""Read invoice scans with the local Tesseract executable."""

import csv
import io
import os
import subprocess
from statistics import median


class InvoiceOCRError(ValueError):
    pass


def text_from_tsv(tsv):
    words = []
    for entry in csv.DictReader(io.StringIO(tsv), delimiter='\t', quoting=csv.QUOTE_NONE):
        if entry['level'] == '5' and entry['text'] and entry['text'].strip():
            left, top, width, height = (int(entry[key]) for key in ('left', 'top', 'width', 'height'))
            words.append((top + height / 2, left, width, height, entry['text'].strip()))
    if not words:
        return ''

    typical_height = median(word[3] for word in words)
    rows = []
    row_center = None
    for center, left, width, _, word in sorted(words):
        if row_center is None or center - row_center > typical_height * 0.55:
            rows.append([])
            row_center = center
        rows[-1].append((left, width, word))

    lines = []
    for row in rows:
        cells = []
        previous_end = None
        for left, width, word in sorted(row):
            if previous_end is None or left - previous_end > typical_height * 0.9:
                cells.append(word)
            else:
                cells[-1] += ' ' + word
            previous_end = left + width
        lines.append('  '.join(cells))
    return '\n'.join(lines)


def read_scanned_image(image):
    with io.BytesIO() as source:
        image.save(source, format='PNG')
        try:
            result = subprocess.run(
                [os.getenv('TESSERACT_CMD') or 'tesseract', 'stdin', 'stdout', '--psm', '11', 'tsv'],
                input=source.getvalue(), capture_output=True, check=True, timeout=60,
            )
        except OSError as exc:
            raise InvoiceOCRError(
                'Image OCR is unavailable. Install Tesseract on the backend or set TESSERACT_CMD, then retry extraction.'
            ) from exc
        except subprocess.SubprocessError as exc:
            raise InvoiceOCRError('Image OCR failed to read the scan. Retry with a clear image or PDF.') from exc
    return text_from_tsv(result.stdout.decode('utf-8', errors='replace'))
