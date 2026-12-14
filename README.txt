DESKTOP TEST
============

1. Plug this drive into the Windows computer to be tested.
2. Open the drive and double-click "Start Test".
3. Choose "Yes" on the permission prompt (needed for full hardware access).
4. 18 automated checks run first (about 4-5 minutes): system, processor, memory,
   storage health, graphics, audio, network, drivers, thermals and power,
   stability logs, Windows integrity, security, a 7-workload processor suite,
   a 30-second processor stress test, memory bandwidth and latency, an
   8-pattern memory integrity test, storage speed and internet speed.
5. Then 12 visual and guided tests: display colors and levels, motion and
   refresh rate, graphics stress, left/right speakers, volume keys, frequency
   response, speaker-to-microphone loopback, microphone recording, camera,
   keyboard and mouse, touch / screen coverage, USB ports.
6. The final report is saved automatically to the "Reports" folder on this drive
   (HTML for viewing, JSON for records, LOG with every step the engine ran).
   Use "Save as PDF" for a PDF copy.

During the automated checks the top of the screen shows live CPU load, clock
speed, temperature (when the computer exposes it), memory, network and elapsed
time, and the engine log streams on the right.

The test runs full screen. To leave early, click the X in the top-right corner
twice, or press Alt+F4. No test is ever skipped automatically: the program waits
for every check to finish, and if the diagnostics engine stops it is restarted
and continues where it left off. If the same check stops the engine twice (for
example because security software blocks it), that check is marked as failed in
the report and the rest continue. Only if a check takes more than 2.5 minutes
does a manual "Skip" button appear.

If something goes wrong, send the .log file from the Reports folder.

Nothing is installed on the tested computer. Temporary files are removed on Finish.
Requirements: Windows 10 or 11 with Microsoft Edge or Google Chrome.
