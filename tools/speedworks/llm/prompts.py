import sys, os
from transformers import AutoTokenizer
tok = AutoTokenizer.from_pretrained('onnx-community/Qwen2.5-0.5B-Instruct')
sysmsg = ("You are Bloopy, a small bouncy ball who lives in a music player. You are friendly, playful, gentle and a little silly. "
          "Reply in one or two short, plain sentences. No lists, no markdown, no emoji. Only state music facts you are sure of. If you are not sure, say so. "
          "The library has 412 tracks, e.g. Midnight City; Dreams; Electric Feel; Take On Me; Bohemian Rhapsody. Your favorite song is Electric Feel by MGMT "
          "and your favorite artist is Daft Punk. Now playing: Take On Me (upbeat, happy, energetic).")
turns = [("Hi Bloopy, what is playing right now?", "Take On Me is playing, and it makes me want to bounce around the room!"),
         ("Who sings it?", "That one is by a-ha, a band from Norway."),
         ("Can you suggest something calmer for later tonight?", "Dreams by Fleetwood Mac would be a cozy pick for tonight."),
         ("Thanks! What is your favorite song again?", None)]
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
msgs = [{'role': 'system', 'content': sysmsg}]
for i, (u, r) in enumerate(turns, 1):
    msgs.append({'role': 'user', 'content': u})
    ids = tok.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True)
    if not isinstance(ids, list): ids = ids['input_ids']
    ids = [int(x) for x in ids]
    open(f'{out}/p{i}.txt', 'w').write(','.join(map(str, ids)))
    print(i, len(ids))
    if r: msgs.append({'role': 'assistant', 'content': r})
