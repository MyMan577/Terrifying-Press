# Sound loss of each coarser hop against the model's own hop, for each stem: SNR in dB (higher = closer; the 8-bit
# builds had to reach 25 dB).
import sys, numpy as np, soundfile as sf
ref = sys.argv[1]
for alt in sys.argv[2:]:
    out = []
    for s in ('vocals', 'instrumental'):
        r, _ = sf.read(f'{ref}-{s}.wav'); x, _ = sf.read(f'{alt}-{s}.wav')
        n = min(len(r), len(x)); r, x = r[:n], x[:n]
        out.append(f'{s} {10*np.log10(np.sum(r*r)/max(1e-12, np.sum((r-x)**2))):.1f} dB')
    print(f'| {alt} | ' + ' | '.join(out) + ' |')
