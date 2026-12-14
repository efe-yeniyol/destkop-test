# Desktop Test

**A portable, install-free hardware diagnostic for Windows PCs that runs from a USB drive.**

Plug the drive in, double-click **Start Test**, and the computer is examined in depth: processor, memory, storage, graphics, display, sound, microphone, camera, keyboard, touch and USB ports. It finishes with a clean, detailed report in English, saved to the drive. Nothing is installed on the tested computer.

Useful for repair shops, IT teams, second-hand buyers and sellers, and anyone who wants to know the real condition of a PC.

## What it tests

**18 automated checks** (about 4–5 minutes)

| Area | What is measured |
|---|---|
| System | Manufacturer, model, serial, BIOS, Windows version |
| Processor | Model, cores, clocks, a 7-workload suite (integer, floating point, primes, matrix multiply, hashing, compression, sorting) on one core and all cores, a 30-second stress test with clock-drop and temperature tracking |
| Memory | Modules and slots, read/write/copy bandwidth, L1/L2/L3/RAM latency, an 8-pattern integrity test |
| Storage | SMART health, wear, temperature, error logs, sequential and random 4K read/write speed |
| Graphics & display | GPUs, drivers, monitors, resolution |
| Audio, camera | Devices and their state |
| Network | Adapters, DNS, latency, packet loss, download speed |
| Devices | Driver problems, USB controllers |
| Thermals & power | Thermal zones, fans, battery wear, power plan |
| Stability | Unexpected shutdowns, blue screens, hardware errors (30 days) |
| Windows integrity | Component store, pending reboot, TRIM, page file, old drivers |
| Security | TPM, Secure Boot, antivirus, firewall, BitLocker, activation |

**12 visual and guided tests**: display colors and levels, motion and refresh rate, graphics stress, left/right speakers, volume keys, frequency response, speaker-to-microphone loopback, microphone, camera, keyboard and mouse, full-screen touch coverage, USB ports.

During the scan the screen shows live CPU load, clock, temperature, memory, network and the engine log.

## How to use

1. Copy the contents of this repository to the root of a USB drive (exFAT or FAT32).
2. Plug it into the Windows 10/11 computer to test.
3. Double-click **Start Test** and accept the permission prompt (needed for SMART, TPM and similar details; the test also works without it, with fewer details).
4. Follow the on-screen tests. The report (HTML, JSON and a log) is saved to `Reports/`.

Windows does not allow programs to start automatically from USB drives, so the double-click is required.

## How it works

- `Start Test.cmd` starts `app/engine.ps1` with Windows PowerShell 5.1 (built into Windows).
- `engine.ps1` runs a small local web server on `127.0.0.1` only, starts the collector and opens Microsoft Edge or Google Chrome in full-screen kiosk mode.
- `app/collect.ps1` gathers hardware information (WMI/CIM, event logs, Core Audio) and runs the benchmarks, written in C# and compiled in memory with `Add-Type`. Progress goes to a state file that the interface polls.
- `app/ui/` is the full-screen interface and report: plain HTML, CSS and JavaScript, no dependencies, no build step.

## Privacy

Everything runs locally. Nothing is uploaded. The only network traffic is the optional internet speed test, which downloads a test file from a public speed-test server (Cloudflare, OVH, Hetzner or Tele2). Reports contain the computer's serial number and hardware details. Review them before you share them.

## Limitations

- Windows 10 and 11 only, with Edge or Chrome installed.
- Some security software may block or slow the benchmarks. If a check stops the engine twice, it is marked as failed and the rest continue.
- Temperatures are only shown when the computer's firmware exposes them.
- Results are indicative. They do not replace a manufacturer's diagnostic.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
