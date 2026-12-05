# Power line monitor specs

Prefix `MAINS`. Design: `mains-design.md`. The problems served are in brackets.

- [ ] **MAINS-001** [1]: When choosing a setting from tracker readings taken with each candidate, the power line monitor shall take as the nominal frequency 50 Hz or 60 Hz, whichever has a candidate whose readings hold hum (at least half of them carry a frequency), the one whose holding candidate has the higher median signal-to-noise ratio if both do, and report the power line not heard while neither does.
- [ ] **MAINS-002** [1]: The power line monitor shall track, among the chosen nominal frequency's candidates whose readings hold hum, the 2nd or the 3rd harmonic, whichever has the higher median signal-to-noise ratio in its readings (the 2nd on a tie), with band half-width `w = max(1.5, 3 / h)` Hz in grid terms.
- [ ] **MAINS-003** [1]: The power line monitor shall report each reading as heard, with the grid frequency in hertz, the SNR in dB, the setting and the reading's label, when the reading carries a frequency, or as not heard otherwise, and never as a tier, a warning or a prediction.
- [ ] **MAINS-004** [1]: When charging stops and the hum is lost (the first reading not heard after one heard) at most the charger window of 10 s apart, in either order, the power line monitor shall report "power looks off" with the time charging stopped, and shall send nothing.
- [ ] **MAINS-005** [1]: The power line monitor shall read no clock, draw no randomness and keep no state beyond the readings and charging changes given to it, and give identical results for identical input.
