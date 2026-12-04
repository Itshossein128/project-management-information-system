"""Return the headers and cells from an A.2 browser download as JSON."""

import json
import sys

from openpyxl import load_workbook


with open(sys.argv[1], 'rb') as stream:
    book = load_workbook(stream, read_only=True)
    try:
        assert len(book.worksheets) == 1
        rows = list(book.active.iter_rows(values_only=True))
        print(json.dumps({'headers': rows[0], 'rows': rows[1:]}))
    finally:
        book.close()
