#!/usr/bin/env python3
"""Private local PDF page locator. Searches page text without exporting it."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT / '.knowledge' / 'pmi-pages.sqlite3'
SOURCE = Path('/home/hossein/Downloads/Documents')
PDFS = {
    'pmbokguide_eighthed_eng.pdf': 'PMBOK Guide, Eighth Edition (2025)',
    'processgroupspracticeguide_eng.pdf': 'Process Groups: A Practice Guide (2022)',
    'Construction Extension to the PMBOK.pdf': 'Construction Extension to PMBOK (2016)',
    'dokumen.pub_practice-standard-for-work-breakdown-structures-3nbsped-1628256192-9781628256192.pdf': 'Work Breakdown Structures, Third Edition (2019)',
    'practice-standard-for-scheduling-thirdnbsped-9781628255614-1628255617_compress.pdf': 'Scheduling, Third Edition (2019)',
}

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def build():
    DB.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=DB.parent, prefix='pmi-pages-', suffix='.sqlite3', delete=False) as tmp:
        staging = Path(tmp.name)
    try:
        with sqlite3.connect(staging) as db:
            db.execute('create table sources (filename text primary key, title text, sha256 text, page_count integer)')
            db.execute('create virtual table pages using fts5(filename UNINDEXED, page UNINDEXED, body)')
            for filename, title in PDFS.items():
                file = SOURCE / filename
                before = sha(file)
                raw = subprocess.check_output(['pdftotext', '-layout', str(file), '-'], stderr=subprocess.DEVNULL).decode('utf8', errors='replace')
                chunks = raw.split('\f')
                if chunks[-1] == '':
                    chunks.pop()
                if sha(file) != before:
                    raise RuntimeError(f'Source changed: {filename}')
                db.execute('insert into sources values (?,?,?,?)', (filename,title,before,len(chunks)))
                for i, body in enumerate(chunks, 1):
                    # No identity/watermark text in the search corpus; original PDFs unchanged.
                    body = '\n'.join(line for line in body.splitlines() if not re.search(r'licensed to:|PMI Member benefit licensed to:', line, re.I))
                    db.execute('insert into pages values (?,?,?)', (filename, i, body))
            count = db.execute('select count(*) from pages').fetchone()[0]
        staging.chmod(0o600)
        staging.replace(DB)
        print(json.dumps({'sources': len(PDFS), 'physical_pages': count, 'index': str(DB)}))
    finally:
        staging.unlink(missing_ok=True)

def search(query, limit):
    tokens = re.findall(r'[^\W_]+',query, re.UNICODE)
    if not tokens:
        raise ValueError('Search must contain words')
    match = ' AND '.join('"'+t+'"' for t in tokens)
    with sqlite3.connect(f'{DB.as_uri()}?mode=ro', uri=True) as db:
        sources = db.execute('select filename,sha256 from sources').fetchall()
        for filename, fingerprint in sources:
            if sha(SOURCE / filename) != fingerprint:
                raise RuntimeError(f'Stale PDF: {filename}; rerun index')
        rows = db.execute('select sources.title, pages.filename, pages.page, bm25(pages) from pages join sources using(filename) where pages match ? order by bm25(pages) limit ?', (match,limit)).fetchall()
    print(json.dumps([{'title':title,'source':str(SOURCE/filename),'physical_pdf_page':page,'rank_score':score} for title,filename,page,score in rows],ensure_ascii=False,indent=2))

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command',required=True)
    sub.add_parser('index')
    p = sub.add_parser('search'); p.add_argument('query'); p.add_argument('--limit',type=int,default=5, choices=range(1,21),metavar='1..20')
    args=parser.parse_args()
    if args.command=='index': build()
    else: search(args.query,args.limit)
