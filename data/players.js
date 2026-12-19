/**
 * Curated pool of 60 T20 cricket players across Marquee, BAT, AR, WK, and BOWL sets.
 * Prices are in Crores (₹ Cr).
 */

const PLAYERS = [
  // ==================== MARQUEE SET (8) ====================
  {
    id: 'p1', name: 'Virat Kohli', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Marquee', basePrice: 2.0, rating: 96,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Medium',
    stats: { matches: 252, runs: 8004, strikeRate: 131.9, average: 38.6, wickets: 4, economy: 8.8 }
  },
  {
    id: 'p2', name: 'Jasprit Bumrah', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Marquee', basePrice: 2.0, rating: 97,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast',
    stats: { matches: 133, runs: 69, strikeRate: 68.3, average: 7.7, wickets: 165, economy: 7.3 }
  },
  {
    id: 'p3', name: 'Rashid Khan', country: 'AFG', isOverseas: true, role: 'BOWL',
    tier: 'Marquee', basePrice: 2.0, rating: 95,
    battingStyle: 'RHB', bowlingStyle: 'Leg-break Googly',
    stats: { matches: 121, runs: 545, strikeRate: 137.3, average: 13.3, wickets: 149, economy: 6.8 }
  },
  {
    id: 'p4', name: 'Hardik Pandya', country: 'IND', isOverseas: false, role: 'AR',
    tier: 'Marquee', basePrice: 2.0, rating: 93,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast-Medium',
    stats: { matches: 137, runs: 2525, strikeRate: 145.6, average: 28.7, wickets: 64, economy: 8.9 }
  },
  {
    id: 'p5', name: 'Pat Cummins', country: 'AUS', isOverseas: true, role: 'BOWL',
    tier: 'Marquee', basePrice: 2.0, rating: 93,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast',
    stats: { matches: 58, runs: 515, strikeRate: 149.3, average: 19.1, wickets: 63, economy: 8.7 }
  },
  {
    id: 'p6', name: 'Jos Buttler', country: 'ENG', isOverseas: true, role: 'WK',
    tier: 'Marquee', basePrice: 2.0, rating: 94,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 107, runs: 3582, strikeRate: 147.5, average: 38.1, wickets: 0, economy: 0 }
  },
  {
    id: 'p7', name: 'Suryakumar Yadav', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Marquee', basePrice: 2.0, rating: 94,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Offbreak',
    stats: { matches: 150, runs: 3594, strikeRate: 145.3, average: 32.4, wickets: 0, economy: 0 }
  },
  {
    id: 'p8', name: 'Ben Stokes', country: 'ENG', isOverseas: true, role: 'AR',
    tier: 'Marquee', basePrice: 2.0, rating: 91,
    battingStyle: 'LHB', bowlingStyle: 'Right-arm Fast-Medium',
    stats: { matches: 45, runs: 935, strikeRate: 133.9, average: 24.6, wickets: 28, economy: 8.6 }
  },

  // ==================== BATSMEN (14) ====================
  {
    id: 'p9', name: 'Rohit Sharma', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Tier 1', basePrice: 2.0, rating: 93,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Offbreak',
    stats: { matches: 257, runs: 6628, strikeRate: 131.1, average: 29.7, wickets: 15, economy: 8.0 }
  },
  {
    id: 'p10', name: 'Shubman Gill', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Tier 1', basePrice: 1.5, rating: 91,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 103, runs: 3216, strikeRate: 135.7, average: 37.8, wickets: 0, economy: 0 }
  },
  {
    id: 'p11', name: 'Yashasvi Jaiswal', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Tier 1', basePrice: 1.5, rating: 90,
    battingStyle: 'LHB', bowlingStyle: 'Leg-break',
    stats: { matches: 53, runs: 1607, strikeRate: 150.6, average: 32.1, wickets: 0, economy: 0 }
  },
  {
    id: 'p12', name: 'Travis Head', country: 'AUS', isOverseas: true, role: 'BAT',
    tier: 'Tier 1', basePrice: 1.5, rating: 92,
    battingStyle: 'LHB', bowlingStyle: 'Right-arm Offbreak',
    stats: { matches: 25, runs: 772, strikeRate: 174.3, average: 36.8, wickets: 2, economy: 9.2 }
  },
  {
    id: 'p13', name: 'Faf du Plessis', country: 'SA', isOverseas: true, role: 'BAT',
    tier: 'Tier 1', basePrice: 1.5, rating: 89,
    battingStyle: 'RHB', bowlingStyle: 'Leg-break',
    stats: { matches: 145, runs: 4571, strikeRate: 136.4, average: 36.0, wickets: 0, economy: 0 }
  },
  {
    id: 'p14', name: 'Rinku Singh', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Tier 1', basePrice: 1.0, rating: 88,
    battingStyle: 'LHB', bowlingStyle: 'Right-arm Offbreak',
    stats: { matches: 46, runs: 893, strikeRate: 143.3, average: 30.8, wickets: 0, economy: 0 }
  },
  {
    id: 'p15', name: 'Ruturaj Gaikwad', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Tier 1', basePrice: 1.5, rating: 90,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 66, runs: 2380, strikeRate: 136.9, average: 41.8, wickets: 0, economy: 0 }
  },
  {
    id: 'p16', name: 'David Miller', country: 'SA', isOverseas: true, role: 'BAT',
    tier: 'Tier 2', basePrice: 1.0, rating: 87,
    battingStyle: 'LHB', bowlingStyle: '-',
    stats: { matches: 130, runs: 2924, strikeRate: 139.2, average: 36.6, wickets: 0, economy: 0 }
  },
  {
    id: 'p17', name: 'Shimron Hetmyer', country: 'WI', isOverseas: true, role: 'BAT',
    tier: 'Tier 2', basePrice: 1.0, rating: 85,
    battingStyle: 'LHB', bowlingStyle: '-',
    stats: { matches: 72, runs: 1243, strikeRate: 153.1, average: 31.9, wickets: 0, economy: 0 }
  },
  {
    id: 'p18', name: 'Shreyas Iyer', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Tier 1', basePrice: 1.5, rating: 89,
    battingStyle: 'RHB', bowlingStyle: 'Leg-break',
    stats: { matches: 115, runs: 3127, strikeRate: 127.5, average: 32.2, wickets: 0, economy: 0 }
  },
  {
    id: 'p19', name: 'Tilak Varma', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Tier 2', basePrice: 1.0, rating: 86,
    battingStyle: 'LHB', bowlingStyle: 'Right-arm Offbreak',
    stats: { matches: 38, runs: 1156, strikeRate: 146.3, average: 39.9, wickets: 0, economy: 0 }
  },
  {
    id: 'p20', name: 'Harry Brook', country: 'ENG', isOverseas: true, role: 'BAT',
    tier: 'Tier 2', basePrice: 1.0, rating: 84,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Medium',
    stats: { matches: 22, runs: 490, strikeRate: 141.5, average: 27.2, wickets: 0, economy: 0 }
  },
  {
    id: 'p21', name: 'Sai Sudharsan', country: 'IND', isOverseas: false, role: 'BAT',
    tier: 'Emerging', basePrice: 0.5, rating: 83,
    battingStyle: 'LHB', bowlingStyle: 'Leg-break',
    stats: { matches: 25, runs: 1034, strikeRate: 139.2, average: 47.0, wickets: 0, economy: 0 }
  },
  {
    id: 'p22', name: 'Jake Fraser-McGurk', country: 'AUS', isOverseas: true, role: 'BAT',
    tier: 'Emerging', basePrice: 0.5, rating: 83,
    battingStyle: 'RHB', bowlingStyle: 'Leg-break',
    stats: { matches: 15, runs: 420, strikeRate: 210.4, average: 30.0, wickets: 0, economy: 0 }
  },

  // ==================== ALL-ROUNDERS (14) ====================
  {
    id: 'p23', name: 'Ravindra Jadeja', country: 'IND', isOverseas: false, role: 'AR',
    tier: 'Tier 1', basePrice: 2.0, rating: 92,
    battingStyle: 'LHB', bowlingStyle: 'Slow Left-arm Orthodox',
    stats: { matches: 240, runs: 2959, strikeRate: 129.7, average: 27.4, wickets: 160, economy: 7.6 }
  },
  {
    id: 'p24', name: 'Andre Russell', country: 'WI', isOverseas: true, role: 'AR',
    tier: 'Tier 1', basePrice: 2.0, rating: 92,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast',
    stats: { matches: 127, runs: 2484, strikeRate: 174.9, average: 29.2, wickets: 115, economy: 9.3 }
  },
  {
    id: 'p25', name: 'Sunil Narine', country: 'WI', isOverseas: true, role: 'AR',
    tier: 'Tier 1', basePrice: 2.0, rating: 93,
    battingStyle: 'LHB', bowlingStyle: 'Right-arm Offbreak',
    stats: { matches: 177, runs: 1534, strikeRate: 165.8, average: 17.4, wickets: 180, economy: 6.7 }
  },
  {
    id: 'p26', name: 'Axar Patel', country: 'IND', isOverseas: false, role: 'AR',
    tier: 'Tier 1', basePrice: 1.5, rating: 90,
    battingStyle: 'LHB', bowlingStyle: 'Slow Left-arm Orthodox',
    stats: { matches: 150, runs: 1653, strikeRate: 130.9, average: 21.5, wickets: 123, economy: 7.3 }
  },
  {
    id: 'p27', name: 'Glenn Maxwell', country: 'AUS', isOverseas: true, role: 'AR',
    tier: 'Tier 1', basePrice: 1.5, rating: 89,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Offbreak',
    stats: { matches: 134, runs: 2771, strikeRate: 156.7, average: 24.7, wickets: 37, economy: 8.3 }
  },
  {
    id: 'p28', name: 'Liam Livingstone', country: 'ENG', isOverseas: true, role: 'AR',
    tier: 'Tier 2', basePrice: 1.0, rating: 86,
    battingStyle: 'RHB', bowlingStyle: 'Leg-break / Offbreak',
    stats: { matches: 39, runs: 939, strikeRate: 162.5, average: 28.5, wickets: 11, economy: 8.9 }
  },
  {
    id: 'p29', name: 'Sam Curran', country: 'ENG', isOverseas: true, role: 'AR',
    tier: 'Tier 2', basePrice: 1.5, rating: 87,
    battingStyle: 'LHB', bowlingStyle: 'Left-arm Medium-Fast',
    stats: { matches: 59, runs: 883, strikeRate: 136.5, average: 25.2, wickets: 58, economy: 9.6 }
  },
  {
    id: 'p30', name: 'Shivam Dube', country: 'IND', isOverseas: false, role: 'AR',
    tier: 'Tier 2', basePrice: 1.0, rating: 87,
    battingStyle: 'LHB', bowlingStyle: 'Right-arm Medium',
    stats: { matches: 65, runs: 1502, strikeRate: 146.7, average: 30.0, wickets: 5, economy: 9.1 }
  },
  {
    id: 'p31', name: 'Marcus Stoinis', country: 'AUS', isOverseas: true, role: 'AR',
    tier: 'Tier 2', basePrice: 1.0, rating: 86,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Medium',
    stats: { matches: 96, runs: 1866, strikeRate: 142.0, average: 28.3, wickets: 43, economy: 9.5 }
  },
  {
    id: 'p32', name: 'Abhishek Sharma', country: 'IND', isOverseas: false, role: 'AR',
    tier: 'Tier 2', basePrice: 1.0, rating: 88,
    battingStyle: 'LHB', bowlingStyle: 'Slow Left-arm Orthodox',
    stats: { matches: 63, runs: 1377, strikeRate: 155.1, average: 25.5, wickets: 11, economy: 8.8 }
  },
  {
    id: 'p33', name: 'Nitish Kumar Reddy', country: 'IND', isOverseas: false, role: 'AR',
    tier: 'Emerging', basePrice: 0.5, rating: 82,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Medium',
    stats: { matches: 15, runs: 303, strikeRate: 142.9, average: 33.7, wickets: 3, economy: 10.2 }
  },
  {
    id: 'p34', name: 'Cameron Green', country: 'AUS', isOverseas: true, role: 'AR',
    tier: 'Tier 2', basePrice: 1.0, rating: 86,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast-Medium',
    stats: { matches: 29, runs: 707, strikeRate: 153.7, average: 41.6, wickets: 16, economy: 9.1 }
  },
  {
    id: 'p35', name: 'Washington Sundar', country: 'IND', isOverseas: false, role: 'AR',
    tier: 'Emerging', basePrice: 0.5, rating: 81,
    battingStyle: 'LHB', bowlingStyle: 'Right-arm Offbreak',
    stats: { matches: 60, runs: 378, strikeRate: 116.3, average: 14.5, wickets: 37, economy: 7.5 }
  },
  {
    id: 'p36', name: 'Wanindu Hasaranga', country: 'SL', isOverseas: true, role: 'AR',
    tier: 'Tier 2', basePrice: 1.0, rating: 86,
    battingStyle: 'RHB', bowlingStyle: 'Leg-break',
    stats: { matches: 26, runs: 72, strikeRate: 102.8, average: 7.2, wickets: 35, economy: 8.1 }
  },

  // ==================== WICKET-KEEPERS (10) ====================
  {
    id: 'p37', name: 'MS Dhoni', country: 'IND', isOverseas: false, role: 'WK',
    tier: 'Tier 1', basePrice: 2.0, rating: 91,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 264, runs: 5243, strikeRate: 137.5, average: 39.1, wickets: 0, economy: 0 }
  },
  {
    id: 'p38', name: 'Rishabh Pant', country: 'IND', isOverseas: false, role: 'WK',
    tier: 'Tier 1', basePrice: 2.0, rating: 92,
    battingStyle: 'LHB', bowlingStyle: '-',
    stats: { matches: 111, runs: 3284, strikeRate: 148.9, average: 35.3, wickets: 0, economy: 0 }
  },
  {
    id: 'p39', name: 'KL Rahul', country: 'IND', isOverseas: false, role: 'WK',
    tier: 'Tier 1', basePrice: 2.0, rating: 91,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 132, runs: 4683, strikeRate: 134.6, average: 45.5, wickets: 0, economy: 0 }
  },
  {
    id: 'p40', name: 'Sanju Samson', country: 'IND', isOverseas: false, role: 'WK',
    tier: 'Tier 1', basePrice: 1.5, rating: 90,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 168, runs: 4419, strikeRate: 138.9, average: 30.7, wickets: 0, economy: 0 }
  },
  {
    id: 'p41', name: 'Heinrich Klaasen', country: 'SA', isOverseas: true, role: 'WK',
    tier: 'Tier 1', basePrice: 1.5, rating: 92,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 35, runs: 993, strikeRate: 168.3, average: 38.2, wickets: 0, economy: 0 }
  },
  {
    id: 'p42', name: 'Nicholas Pooran', country: 'WI', isOverseas: true, role: 'WK',
    tier: 'Tier 1', basePrice: 1.5, rating: 90,
    battingStyle: 'LHB', bowlingStyle: '-',
    stats: { matches: 76, runs: 1769, strikeRate: 162.3, average: 32.2, wickets: 0, economy: 0 }
  },
  {
    id: 'p43', name: 'Ishan Kishan', country: 'IND', isOverseas: false, role: 'WK',
    tier: 'Tier 2', basePrice: 1.0, rating: 86,
    battingStyle: 'LHB', bowlingStyle: '-',
    stats: { matches: 105, runs: 2644, strikeRate: 135.9, average: 28.4, wickets: 0, economy: 0 }
  },
  {
    id: 'p44', name: 'Quinton de Kock', country: 'SA', isOverseas: true, role: 'WK',
    tier: 'Tier 2', basePrice: 1.0, rating: 87,
    battingStyle: 'LHB', bowlingStyle: '-',
    stats: { matches: 107, runs: 3157, strikeRate: 134.2, average: 31.3, wickets: 0, economy: 0 }
  },
  {
    id: 'p45', name: 'Phil Salt', country: 'ENG', isOverseas: true, role: 'WK',
    tier: 'Tier 2', basePrice: 1.0, rating: 87,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 21, runs: 653, strikeRate: 175.5, average: 34.4, wickets: 0, economy: 0 }
  },
  {
    id: 'p46', name: 'Dhruv Jurel', country: 'IND', isOverseas: false, role: 'WK',
    tier: 'Emerging', basePrice: 0.5, rating: 81,
    battingStyle: 'RHB', bowlingStyle: '-',
    stats: { matches: 27, runs: 347, strikeRate: 151.5, average: 23.1, wickets: 0, economy: 0 }
  },

  // ==================== BOWLERS (14) ====================
  {
    id: 'p47', name: 'Mitchell Starc', country: 'AUS', isOverseas: true, role: 'BOWL',
    tier: 'Tier 1', basePrice: 2.0, rating: 91,
    battingStyle: 'LHB', bowlingStyle: 'Left-arm Fast',
    stats: { matches: 41, runs: 105, strikeRate: 98.1, average: 13.1, wickets: 51, economy: 8.2 }
  },
  {
    id: 'p48', name: 'Trent Boult', country: 'NZ', isOverseas: true, role: 'BOWL',
    tier: 'Tier 1', basePrice: 1.5, rating: 91,
    battingStyle: 'RHB', bowlingStyle: 'Left-arm Fast-Medium',
    stats: { matches: 104, runs: 85, strikeRate: 97.7, average: 12.1, wickets: 121, economy: 8.3 }
  },
  {
    id: 'p49', name: 'Mohammed Shami', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Tier 1', basePrice: 1.5, rating: 91,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast',
    stats: { matches: 110, runs: 74, strikeRate: 84.1, average: 6.2, wickets: 127, economy: 8.4 }
  },
  {
    id: 'p50', name: 'Kuldeep Yadav', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Tier 1', basePrice: 1.5, rating: 90,
    battingStyle: 'LHB', bowlingStyle: 'Left-arm Chinaman',
    stats: { matches: 84, runs: 183, strikeRate: 87.6, average: 13.1, wickets: 87, economy: 8.1 }
  },
  {
    id: 'p51', name: 'Yuzvendra Chahal', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Tier 1', basePrice: 1.5, rating: 90,
    battingStyle: 'RHB', bowlingStyle: 'Leg-break Googly',
    stats: { matches: 160, runs: 37, strikeRate: 41.6, average: 4.6, wickets: 205, economy: 7.8 }
  },
  {
    id: 'p52', name: 'Arshdeep Singh', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Tier 1', basePrice: 1.5, rating: 89,
    battingStyle: 'LHB', bowlingStyle: 'Left-arm Medium-Fast',
    stats: { matches: 65, runs: 29, strikeRate: 69.0, average: 5.8, wickets: 76, economy: 9.0 }
  },
  {
    id: 'p53', name: 'Kagiso Rabada', country: 'SA', isOverseas: true, role: 'BOWL',
    tier: 'Tier 1', basePrice: 1.5, rating: 89,
    battingStyle: 'LHB', bowlingStyle: 'Right-arm Fast',
    stats: { matches: 80, runs: 206, strikeRate: 103.5, average: 12.1, wickets: 117, economy: 8.5 }
  },
  {
    id: 'p54', name: 'Mohammed Siraj', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Tier 2', basePrice: 1.0, rating: 87,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast',
    stats: { matches: 93, runs: 109, strikeRate: 90.1, average: 12.1, wickets: 93, economy: 8.6 }
  },
  {
    id: 'p55', name: 'Varun Chakaravarthy', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Tier 2', basePrice: 1.0, rating: 88,
    battingStyle: 'RHB', bowlingStyle: 'Mystery Spin',
    stats: { matches: 71, runs: 25, strikeRate: 62.5, average: 6.3, wickets: 83, economy: 7.6 }
  },
  {
    id: 'p56', name: 'Matheesha Pathirana', country: 'SL', isOverseas: true, role: 'BOWL',
    tier: 'Tier 2', basePrice: 1.0, rating: 87,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Sling Fast',
    stats: { matches: 20, runs: 0, strikeRate: 0, average: 0, wickets: 34, economy: 7.9 }
  },
  {
    id: 'p57', name: 'Jofra Archer', country: 'ENG', isOverseas: true, role: 'BOWL',
    tier: 'Tier 2', basePrice: 1.0, rating: 86,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast',
    stats: { matches: 40, runs: 199, strikeRate: 155.5, average: 16.6, wickets: 48, economy: 7.4 }
  },
  {
    id: 'p58', name: 'Ravi Bishnoi', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Tier 2', basePrice: 1.0, rating: 85,
    battingStyle: 'RHB', bowlingStyle: 'Leg-break Googly',
    stats: { matches: 66, runs: 33, strikeRate: 68.8, average: 4.1, wickets: 63, economy: 7.8 }
  },
  {
    id: 'p59', name: 'Mayank Yadav', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Emerging', basePrice: 0.5, rating: 83,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Express Fast',
    stats: { matches: 4, runs: 0, strikeRate: 0, average: 0, wickets: 7, economy: 7.0 }
  },
  {
    id: 'p60', name: 'Harshit Rana', country: 'IND', isOverseas: false, role: 'BOWL',
    tier: 'Emerging', basePrice: 0.5, rating: 83,
    battingStyle: 'RHB', bowlingStyle: 'Right-arm Fast',
    stats: { matches: 21, runs: 2, strikeRate: 50.0, average: 2.0, wickets: 25, economy: 9.1 }
  }
];

function getEligiblePlayers(options = {}) {
  const { categoryFilter = 'ALL', roleFilter = 'ALL' } = options;

  let filtered = [...PLAYERS];
  if (categoryFilter === 'ELITE') {
    filtered = filtered.filter(p => p.tier === 'Marquee' || p.tier === 'Tier 1');
  } else if (categoryFilter === 'DOMESTIC_ONLY') {
    filtered = filtered.filter(p => !p.isOverseas);
  }

  if (roleFilter === 'BAT_AR') {
    filtered = filtered.filter(p => p.role === 'BAT' || p.role === 'AR' || p.role === 'WK');
  } else if (roleFilter === 'BOWL_AR') {
    filtered = filtered.filter(p => p.role === 'BOWL' || p.role === 'AR');
  }

  return filtered;
}

function buildAuctionPool(poolSize = 40, options = {}) {
  const filtered = getEligiblePlayers(options);

  const marquee = filtered.filter(p => p.tier === 'Marquee');
  const others = filtered.filter(p => p.tier !== 'Marquee');

  const shuffledOthers = [...others].sort(() => Math.random() - 0.5);
  const selected = [...marquee, ...shuffledOthers].slice(0, Math.min(poolSize, filtered.length));

  // Deduplicate by id as an extra safeguard
  const seen = new Set();
  const unique = selected.filter(p => {
    if (seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });

  // Order by set: Marquee -> BAT -> AR -> WK -> BOWL
  const setOrder = { Marquee: 0, BAT: 1, AR: 2, WK: 3, BOWL: 4 };
  return unique
    .sort((a, b) => {
      const setA = a.tier === 'Marquee' ? 0 : setOrder[a.role];
      const setB = b.tier === 'Marquee' ? 0 : setOrder[b.role];
      if (setA !== setB) return setA - setB;
      return b.rating - a.rating;
    })
    .map(p => ({
      imageUrl: null,
      source: 'Curated T20 Career Snapshot',
      lastUpdated: '2026-04-01',
      ...p
    }));
}

module.exports = { PLAYERS, getEligiblePlayers, buildAuctionPool };
