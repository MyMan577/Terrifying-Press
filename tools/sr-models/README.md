# AI upscaler sources

`tools/build_sr_models.py` turns these into `www/pp-sr-models.js` (run it after changing anything here).

| File | What | Licence |
|---|---|---|
| `aimet-weights.json` | QuickSRNet small/medium, XLSR, SESR-M5 (2x, float32) from the Qualcomm AIMET Model Zoo release checkpoints (`*_2x_checkpoint_float32.pth.tar`), read without unpickling their code; SESR's linear blocks collapsed to plain convolutions. | BSD-3-Clause (repo licence) |
| `anime4k/*.glsl` | Anime4K v3.2 Upscale CNN x2 S, M, L and VL, as published for mpv (L and VL: the three colour detail maps and the bilinear enlargement become one 12-channel layer). | MIT (`anime4k/LICENSE`) |
| `artcnn/weights.json` | ArtCNN C4F16, C4F32, C4F32_DS (2x luma doublers for anime), read from the ONNX files of github.com/Artoriuz/ArtCNN (commit 0837e53) by `artcnn/extract.py` (needs `onnx`). The app feeds them BT.709 luma and adds the new luma's detail to the bilinear-enlarged picture. | MIT (`artcnn/LICENSE`) |

The app shows the notices from `www/CREDITS.txt` under Settings > Credits (at the bottom).
The shader versions were checked against a NumPy reference of each model: within 1/255 per pixel.
ArtCNN was also checked against the ONNX files run in onnxruntime: within 0.06/255 away from the picture's edges (the app clamps at the edges, as the mpv shaders do; the ONNX files pad with zeros).
