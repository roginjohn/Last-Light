"""Builds the game's audio (B29, ADR 0034) from tools/audio/sources.json.

For each OpenGameArt pack named there: fetch its page, refuse anything whose licence isn't exactly
CC0, download and unpack it into a cache (outside the repo), then convert every listed file with
ffmpeg to AAC .m4a in public/audio/:
- effects: mono 48 kbps, trimmed, short fades, peak-normalised to -4.5 dBFS (AAC overshoots a little; true peak stays under -1 dBTP) (per-sound volume is set
  in content/audio/sounds.json);
- loops (ambience, music): stereo 80 kbps, 0.5 s fades (the player crossfades its loops),
  loudness-normalised to -24 LUFS integrated, true peak -1.5 dBTP.
It also rewrites the audio table in docs/CREDITS.md.

Usage: python3 -I tools/audio/build.py [--cache DIR]   (needs ffmpeg; 7z archives need py7zr)
"""
import html, json, os, re, subprocess, sys, urllib.parse, urllib.request, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'audio')
CACHE = sys.argv[sys.argv.index('--cache') + 1] if '--cache' in sys.argv else os.path.join(os.path.expanduser('~'), '.cache', 'last-light-audio')


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'last-light-audio-build'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def pack(slug):
    """The pack's folder in the cache, downloaded and unpacked once, after checking it's CC0."""
    d = os.path.join(CACHE, slug)
    meta = os.path.join(d, 'source.json')
    if os.path.exists(meta):
        return d, json.load(open(meta))
    page = get(f'https://opengameart.org/content/{slug}').decode('utf-8', 'replace')
    lic = re.search(r'field-name-field-art-licenses.*?License\(s\):(.*?)</div>\s*</div>', page, re.S)
    lic = html.unescape(re.sub(r'<[^>]+>', ' ', lic.group(1))).split() if lic else []
    if lic != ['CC0']:
        sys.exit(f'{slug}: licence is {lic}, not CC0: refusing it')
    author = re.search(r'field-name-author-submitter.*?Author:(.*?)</div>\s*</div>', page, re.S)
    author = ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', author.group(1))).split()) if author else '?'
    title = re.search(r'<title>(.*?) \|', page)
    files = sorted(set(re.findall(r'href="(https://opengameart.org/sites/default/files/[^"]+)"', page)))
    os.makedirs(d, exist_ok=True)
    for f in files:
        name = os.path.join(d, urllib.parse.unquote(os.path.basename(f)))
        open(name, 'wb').write(get(f))
        if name.endswith('.zip'):
            zipfile.ZipFile(name).extractall(d)
        elif name.endswith('.7z'):
            import py7zr  # only some packs need it

            py7zr.SevenZipFile(name).extractall(d)
    info = {'slug': slug, 'title': html.unescape(title.group(1)) if title else slug, 'author': author, 'licence': 'CC0'}
    json.dump(info, open(meta, 'w'), indent=1)
    return d, info


def peak(path, filters):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', filters + ',volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    m = re.search(r'max_volume: (-?[\d.]+) dB', out)
    return float(m.group(1)) if m else 0.0


def trim(start, dur):
    return f'atrim=start={start}' + (f':duration={dur}' if dur else '') + ',asetpts=PTS-STARTPTS'


def convert(src, dst, start=0, dur=None, loop=False):
    if loop:
        d = dur or float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout)
        af = f'{trim(start, dur)},afade=t=in:d=0.5,afade=t=out:st={max(0, d - 0.5)}:d=0.5,loudnorm=I=-24:TP=-1.5:LRA=11'
        encode(src, dst, af, ['-ac', '2', '-ar', '44100', '-b:a', '80k'])
        return
    base = f'{trim(start, dur)},afade=t=in:d=0.005,areverse,afade=t=in:d=0.03,areverse'
    gain = -4.5 - peak(src, base)
    args = ['-ac', '1', '-ar', '44100', '-b:a', '48k']
    # Encoding can push transients over: measure the true peak of the result and back off until it's under -1.5 dBTP.
    for _ in range(8):
        encode(src, dst, f'{base},volume={gain:.2f}dB', args)
        tp = true_peak(dst)
        if tp <= -1.5:
            return
        gain -= tp + 2.5


def encode(src, dst, af, args):
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-af', af, *args, '-c:a', 'aac', '-movflags', '+faststart', dst], check=True)


def true_peak(path):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    m = re.search(r'Peak:\s+(-?[\d.]+) dBFS', out[out.rfind('Summary:'):])
    return float(m.group(1)) if m else 0.0


def main():
    spec = json.load(open(os.path.join(ROOT, 'tools', 'audio', 'sources.json')))
    os.makedirs(OUT, exist_ok=True)
    used = {}
    for sid, files in spec['sfx'].items():
        for n, (slug, rel, *cut) in enumerate(files, 1):
            d, info = pack(slug)
            convert(os.path.join(d, rel), os.path.join(OUT, f'{sid}-{n}.m4a'), *cut)
            used.setdefault(slug, (info, set()))[1].add(sid)
    for sid, (slug, rel, *cut) in spec['loops'].items():
        d, info = pack(slug)
        convert(os.path.join(d, rel), os.path.join(OUT, f'{sid}.m4a'), *(cut or [0, None]), loop=True)
        used.setdefault(slug, (info, set()))[1].add(sid)
    rows = ['| Pack (OpenGameArt) | Author | License | Sounds |', '|---|---|---|---|']
    for slug, (info, sids) in sorted(used.items()):
        rows.append(f"| [{info['title']}](https://opengameart.org/content/{slug}) | {info['author']} | CC0 | {', '.join(sorted(sids))} |")
    credits = os.path.join(ROOT, 'docs', 'CREDITS.md')
    text = open(credits).read()
    block = '<!-- audio:start (generated by tools/audio/build.py) -->\n' + '\n'.join(rows) + '\n<!-- audio:end -->'
    text = re.sub(r'<!-- audio:start.*?<!-- audio:end -->', block, text, flags=re.S) if 'audio:start' in text else text + '\n' + block + '\n'
    open(credits, 'w').write(text)
    # The file list the game loads from (and the unused-asset check reads).
    files = {'sfx': {sid: [f'audio/{sid}-{n}.m4a' for n in range(1, len(f) + 1)] for sid, f in spec['sfx'].items()},
             'loops': {sid: f'audio/{sid}.m4a' for sid in spec['loops']}}
    json.dump(files, open(os.path.join(ROOT, 'src', 'audio', 'files.json'), 'w'), indent=2)
    open(os.path.join(ROOT, 'src', 'audio', 'files.json'), 'a').write('\n')
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'{len(os.listdir(OUT))} files, {total / 1024:.0f} KiB')


if __name__ == '__main__':
    main()
