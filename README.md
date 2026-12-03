[![Make the best racing game](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/tulig12/senja-circuit-racing-v2/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/tulig12/senja-circuit-racing-v2/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

# Senja Circuit v2

Balapan senja di tepi danau. Kamu Rani, si Kancil Kuning #7, balapan 3 lap
mengelilingi Danau Telaga Senja melawan Bimo, Sari, dan Pak Darto — sementara
matahari tenggelam dan lampu-lampu pasar mulai menyala.

## Cara main

- **↑ / W** gas, **↓ / S** rem & mundur, **← → / A D** belok
- **Space / klik** nitro (isi ulang 6 detik), strip hijau di jalan = boost gratis
- Lewati semua checkpoint tiap lap — tidak ada jalan pintas lewat rumput
- **P** jeda, **M** bisu, **R** balapan lagi setelah finis

## Yang ada di game

- Lintasan loop di sekitar danau: lurusan pasar, tikungan tajam di sudut
  masjid, S-curve di antara sawah, lurusan panjang tepi danau, rumpun palem
- Rival AI dengan gaya masing-masing: Bimo yang stabil, Sari yang
  mengerem telat dan menyalip dari dalam, Pak Darto yang makin cepat
  saat cahaya memudar
- Senja yang makin dalam tiap lap: lap 1 oranye, lap 2 ungu, lap 3 gelap
  dengan lampu depan menyala
- HUD lengkap: lap, posisi P1–P4, timer, speedometer + jarum, minimap,
  dan meter nitro
- Suara mesin, nitro, dan sorakan penonton — semuanya disintesis di browser

## Menjalankan

```sh
node serve.ts
# buka http://localhost:8080
```

Tidak butuh jaringan dan tidak memuat apa pun dari luar folder `game/`.
