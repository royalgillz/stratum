# Power line monitor specs

Prefix `MAINS`. Design: `mains-design.md`. The problems served are in brackets.

- [ ] **MAINS-001** [1]: When choosing a setting from tracker readings taken with each candidate, the power line monitor shall take as the nominal frequency 50 Hz or 60 Hz, whichever candidate's readings hold hum, and report the power line not heard while neither does.
- [ ] **MAINS-002** [1]: The power line monitor shall track the 2nd or the 3rd harmonic, whichever has the higher median signal-to-noise ratio in its readings, with band half-width `w = max(1.5, 3 / h)` Hz in grid terms.
- [ ] **MAINS-003** [1]: The power line monitor shall report each reading as heard, with the grid frequency in hertz, the SNR in dB, the setting and the reading's label, or as not heard, and never as a tier, a warning or a prediction.
- [ ] **MAINS-004** [1]: When charging stops and the hum is lost within the charger window of each other, the power line monitor shall report "power looks off" with the time charging stopped, and shall send nothing.
- [ ] **MAINS-005** [1]: The power line monitor shall read no clock, draw no randomness and keep no state beyond the readings and charging changes given to it, and give identical results for identical input.
