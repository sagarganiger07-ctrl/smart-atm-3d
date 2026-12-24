<div align="center">

# Smart ATM 3D

**A 3D cash machine that always pays out the fewest notes it can.**

### [Open the live demo](https://smart-atm-3d.vercel.app)

Works on desktop and phone. Demo PIN: `1234`

<a href="https://smart-atm-3d.vercel.app"><img src="docs/home.webp" alt="Smart ATM 3D: an orange 3D cash machine beside a panel showing vault cash, balance and note cartridges" width="900"></a>

</div>

## The problem

An ATM holds a limited number of each note. The obvious method, always taking the largest note first, can get stuck.

Say the machine holds one ₹500 note, three ₹200 notes and no ₹100 notes, and a customer asks for ₹600:

| Method | What it does | Result |
| --- | --- | --- |
| Greedy | Takes ₹500, then needs ₹100 | Fails |
| Bounded DP | Takes 3 × ₹200 | Pays exactly ₹600 |

This project finds the smallest number of notes for any amount, without using more notes than each cartridge holds.

## What you can do

- **Use the ATM:** insert the card, enter the PIN, withdraw cash and read the receipt, all on the 3D machine.
- **Look inside:** X-Ray Vault opens the door to show the cartridges and their stock.
- **Follow the algorithm:** DP Inspector shows each step of a withdrawal.
- **Compare methods:** Greedy vs DP runs both on the same request.
- **Change the stock:** Vault Stock empties, refills or loads test scenarios.

| X-Ray vault | Greedy vs DP | Phone |
| --- | --- | --- |
| <img src="docs/vault.webp" alt="Open vault showing four stacked note cartridges" width="380"> | <img src="docs/greedy.webp" alt="Greedy failing on ₹600 while bounded DP succeeds" width="380"> | <img src="docs/phone.webp" alt="Phone layout" width="150"> |

## How it works

1. **Scale:** divide the amount and every note value by their greatest common divisor, `g`.
2. **Split:** break each cartridge count into bundles of 1, 2, 4, … notes.
3. **Solve:** run a 0-1 dynamic program over the bundles to find the fewest notes for each amount.
4. **Trace back:** recover which notes to pay out, then update the stock.

Time is `O((W / g) × S)`, where `W` is the amount and `S` is the number of bundles. The [project report](Smart_ATM_Cash_Management_and_Optimization_System.pdf) has the full pseudocode and a worked example.

## Run it

**Quickest:** download [`smart-atm.html`](smart-atm.html) and open it in a browser. It needs no server or internet.

**Original version with the C++ backend (Windows, Node.js):**

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

**Rebuild the single-file version:**

```bash
cd web
npm install
npm run build
```

The result is `web/dist/index.html`.

## Tests

On Windows, check the C++ engine:

```bash
backend\atm_server.exe --test
```

Run the browser tests (needs Python, Chrome and `pip install selenium`):

```bash
python tests/test_smart_atm_selenium.py
```

## Project layout

| Path | Contents |
| --- | --- |
| `src/` | React and Three.js interface |
| `backend/` | C++14 engine and HTTP server |
| `web/` | Source of the live, single-file version, with the engine ported to TypeScript |
| `smart-atm.html` | Built single-file version |
| `tests/` | Selenium end-to-end tests |

## Known issue

With some note sets, such as 700/500/300/200, the C++ engine's trace-back can use the same bundle twice and exceed a cartridge's stock. The note sets in the app are not affected. The version in `web/` fixes this.

---

This is a simulator for learning. It is not connected to any bank, and no real money is involved.
