#!/usr/bin/env python3
"""THE QR CODE ON THE KIDS ACTIVITY SHEET (job list row 215, 5 Dec 2026).

Writes venueplay/downloads/venueplay-kids-qr.svg: a QR code for https://venueplay.com.au/kids, made
here on this Mac with the python qrcode library (error level M, a 4-module quiet zone), drawn as one
black SVG path on a white square, so it prints sharp at any size and needs no script to show.

The address is written into the file twice for a person to read (data-url and the title). The
real proof that the picture says that address is tools/kids-page.test.py, which reads the squares
back out of the SVG and decodes them.

Takes no arguments. Any argument at all is refused, so a guessed flag never writes anything.
Run from the repo root:  python3 tools/make-kids-qr.py
"""
import sys as _sys_help  # Jobs row 307: --help / -h prints the usage and stops before anything runs
if __name__ == '__main__' and {'-h', '--help'} & set(_sys_help.argv[1:]):
    print(__doc__ or 'no usage written: read the top of ' + _sys_help.argv[0]); _sys_help.exit(0)
import os
import sys

URL = 'https://venueplay.com.au/kids'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'venueplay', 'downloads', 'venueplay-kids-qr.svg')
QUIET = 4


def matrix(url):
    import qrcode
    from qrcode.constants import ERROR_CORRECT_M
    q = qrcode.QRCode(error_correction=ERROR_CORRECT_M, border=0, box_size=1)
    q.add_data(url)
    q.make(fit=True)
    return [[bool(v) for v in row] for row in q.get_matrix()]


def svg(url):
    m = matrix(url)
    n = len(m)
    size = n + 2 * QUIET
    # One square per dark module, joined into one path: "M x y h1 v1 h-1 z".
    d = ''.join('M%d %dh1v1h-1z' % (c + QUIET, r + QUIET) for r in range(n) for c in range(n) if m[r][c])
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d" width="%d" height="%d" '
            'shape-rendering="crispEdges" data-url="%s" data-modules="%d" role="img" aria-label="QR code for %s">'
            '<title>%s</title>'
            '<rect width="%d" height="%d" fill="#FFFFFF"/>'
            '<path fill="#000000" d="%s"/></svg>\n') % (size, size, size * 8, size * 8, url, n, url, url,
                                                        size, size, d)


if __name__ == '__main__':
    if len(sys.argv) > 1:
        print('make-kids-qr.py takes no arguments; nothing written.')
        sys.exit(2)
    with open(OUT, 'w', encoding='utf-8') as fh:
        fh.write(svg(URL))
    print('wrote %s for %s' % (os.path.relpath(OUT, ROOT), URL))
