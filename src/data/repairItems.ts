import { RepairItem } from '../types';

export const REPAIR_ITEMS: RepairItem[] = [
  // --- REFRIGERATION & COOLING ---
  {
    id: 'fridge-domestic',
    name: 'Domestic Refrigerator (Single/Double Door)',
    category: 'refrigeration',
    categoryLabel: 'Refrigeration & Cooling',
    description: 'Home fridge cooling issues, gas recharge, thermostat, or compressor replacement.',
    commonIssues: [
      'Not cooling at all / warm inside',
      'Freezer working but bottom compartment warm',
      'Gas leakage (hissing sound / smell)',
      'Compressor clicking every few minutes and stopping',
      'Excessive ice buildup / frost free defrost failure',
      'Water leaking on kitchen floor',
      'Door seal / gasket loose and not sealing'
    ],
    typicalBrands: ['Samsung', 'LG', 'Ramtons', 'Von Hotpoint', 'Mika', 'Armco', 'Whirlpool', 'Beko'],
    baseEstimatedCostKsh: 2400,
    popular: true
  },
  {
    id: 'deep-freezer',
    name: 'Deep Chest Freezer (Commercial & Domestic)',
    category: 'refrigeration',
    categoryLabel: 'Refrigeration & Cooling',
    description: 'High capacity chest freezers for homes, butcheries, shops, and restaurants.',
    commonIssues: [
      'Food thawing / insufficient freezing temperature',
      'Overheating motor / compressor running continuously',
      'Refrigerant gas low (R134a / R600a refilling needed)',
      'Thermostat dial faulty / stuck in defrost mode',
      'Tripping home circuit breaker when plugged in'
    ],
    typicalBrands: ['Ramtons', 'Bruhm', 'Mika', 'Haier', 'Skyworth', 'Von'],
    baseEstimatedCostKsh: 3000,
    popular: true
  },
  {
    id: 'display-chiller',
    name: 'Supermarket / Beverage Display Chiller',
    category: 'refrigeration',
    categoryLabel: 'Refrigeration & Cooling',
    description: 'Glass-door beverage coolers and commercial reach-in chillers.',
    commonIssues: [
      'Drinks not cold enough',
      'Internal evaporator fan motor stopped',
      'Condenser coil clogged or fan seized',
      'Digital temperature controller showing error code',
      'Compressor relay / starting capacitor burnt'
    ],
    typicalBrands: ['Williams', 'Staycold', 'True', 'Ramtons Commercial', 'Mika Commercial'],
    baseEstimatedCostKsh: 4000
  },
  {
    id: 'air-conditioner',
    name: 'Wall-Mounted Split Air Conditioner',
    category: 'refrigeration',
    categoryLabel: 'Refrigeration & Cooling',
    description: 'Residential and office split AC cooling, gas top-up, and chemical cleaning.',
    commonIssues: [
      'Blowing warm air instead of cold',
      'Indoor unit dripping water indoors',
      'Unpleasant odor or dust clogged filters',
      'Remote control sensor unresponsive',
      'Outdoor compressor unit failing to start'
    ],
    typicalBrands: ['LG', 'Samsung', 'Daikin', 'Midea', 'Gree', 'Aux'],
    baseEstimatedCostKsh: 5000,
    popular: true
  },
  {
    id: 'water-dispenser',
    name: 'Water Dispenser (Hot & Cold Compressor)',
    category: 'refrigeration',
    categoryLabel: 'Refrigeration & Cooling',
    description: 'Bottle or plumbed hot and cold water dispenser repair.',
    commonIssues: [
      'Cold water not cooling (compressor silent)',
      'Hot water not heating (thermostat / coil burnt)',
      'Leaking taps / bottom cabinet reservoir overflow',
      'Electrical sparking or tripping power'
    ],
    typicalBrands: ['Ramtons', 'Von', 'Mika', 'Armco', 'Syinix'],
    baseEstimatedCostKsh: 2000
  },
  {
    id: 'cold-room',
    name: 'Commercial Cold Room / Walk-in Freezer',
    category: 'refrigeration',
    categoryLabel: 'Refrigeration & Cooling',
    description: 'Industrial refrigeration cold storage room for meat, dairy, flowers, or pharma.',
    commonIssues: [
      'Temperature failing to hold target negative degrees',
      'Expansion valve freezing over',
      'Condensing unit high pressure switch lockout',
      'Defrost heaters not energizing',
      'Three-phase electrical compressor overload tripping'
    ],
    typicalBrands: ['Bitzer', 'Copeland', 'Danfoss', 'Frascold'],
    baseEstimatedCostKsh: 9000
  },

  // --- ELECTRICAL INSTALLATIONS & POWER ---
  {
    id: 'distribution-board',
    name: 'Main Consumer Unit / Distribution Board (DB)',
    category: 'electrical',
    categoryLabel: 'Electrical Installations & Power',
    description: 'Circuit breakers (MCB), Earth Leakage (RCD/RCCB), surge protectors, and busbars.',
    commonIssues: [
      'Main breaker tripping constantly with loud click',
      'RCD earth leakage tripping when power is on',
      'Burning plastic smell or buzzing from breaker box',
      'Blown fuse or faulty main isolator switch',
      'Voltage surge damaged breakers after power blackout'
    ],
    typicalBrands: ['Schneider Electric', 'ABB', 'Havells', 'Chint', 'Hager'],
    baseEstimatedCostKsh: 3000,
    popular: true
  },
  {
    id: 'sockets-switches',
    name: 'Wall Sockets, Switches & Lighting Circuits',
    category: 'electrical',
    categoryLabel: 'Electrical Installations & Power',
    description: 'Repair of sparking outlets, dead switches, light points, and ceiling fixtures.',
    commonIssues: [
      'Wall socket sparks when plug inserted',
      'Socket dead / no power to appliances',
      'Light switch stuck or smoking',
      'Flickering ceiling lights or recessed spotlights',
      'Burnt wires inside electrical conduit box'
    ],
    typicalBrands: ['Schneider (Clipsal)', 'MK Electric', 'Crabtree', 'Legrand', 'Anchor'],
    baseEstimatedCostKsh: 1600,
    popular: true
  },
  {
    id: 'house-rewiring',
    name: 'House Wiring & Electrical Installation',
    category: 'electrical',
    categoryLabel: 'Electrical Installations & Power',
    description: 'Comprehensive house wiring, new installations, earthing, conduit laying, fault tracing & rewiring.',
    commonIssues: [
      'House wiring installation for new construction / extension',
      'Shock when touching metallic appliances / poor earthing',
      'Phase imbalance or low voltage from Kenya Power (KPLC) intake',
      'Hidden short circuit in walls causing total blackout',
      'Rodents chewed wires in ceiling attic',
      'Circuit breaker tripping / burnt conduit wires'
    ],
    typicalBrands: ['East African Cables', 'Metsec Cables', 'Kenya Cables', 'Top Cable'],
    baseEstimatedCostKsh: 6000,
    popular: true
  },
  {
    id: 'instant-shower',
    name: 'Instant Shower Water Heater',
    category: 'electrical',
    categoryLabel: 'Electrical Installations & Power',
    description: 'Shower heating elements, copper wiring, dual pole switch, and earth protection.',
    commonIssues: [
      'Water not getting hot (heating element burnt)',
      'Tripping circuit breaker immediately upon turning water on',
      'Slight electrical tingle felt in water stream (critical earthing failure)',
      'Water pressure diaphragm damaged / water leaking from unit',
      'Dual-pole 45A isolator switch burnt or stuck'
    ],
    typicalBrands: ['Lorenzetti', 'Enerbras', 'Fame', 'Bosch', 'Ferroli'],
    baseEstimatedCostKsh: 2000,
    popular: true
  },
  {
    id: 'solar-inverter',
    name: 'Inverter & Solar Power Backup System',
    category: 'electrical',
    categoryLabel: 'Electrical Installations & Power',
    description: 'Solar inverters, hybrid changeover switches, lithium/gel battery backup systems.',
    commonIssues: [
      'Inverter not switching on during KPLC power outage',
      'Batteries not charging or draining within minutes',
      'Inverter alarm beeping continuously (error code)',
      'Automatic changeover switch (ATS) failing to transfer load',
      'Solar panels output voltage lower than normal'
    ],
    typicalBrands: ['Must', 'Growatt', 'Victron Energy', 'Felicity Solar', 'Luminous'],
    baseEstimatedCostKsh: 5000
  },
  {
    id: 'security-lighting',
    name: 'Security Floodlights & Daylight Sensors',
    category: 'electrical',
    categoryLabel: 'Electrical Installations & Power',
    description: 'Compound floodlights, motion sensors, day/night photocells, and perimeter lighting.',
    commonIssues: [
      'Photocell sensor failed / lights stay on all day',
      'Floodlight dead after lightning or rain',
      'Motion detector sensor erratic',
      'Blown driver in LED floodlight'
    ],
    typicalBrands: ['Philips', 'Osram', 'Oppie', 'Opple', 'Tridonic'],
    baseEstimatedCostKsh: 1800
  },

  // --- KITCHEN & HOME APPLIANCES ---
  {
    id: 'smart-tv',
    name: 'Smart TV, LED & OLED Television',
    category: 'appliances',
    categoryLabel: 'Electronics & Home Appliances',
    description: 'Motherboard circuit repair, backlight LED strips, power supply board, and audio ports.',
    commonIssues: [
      'Sound working but screen completely black (backlight failure)',
      'TV not turning on / red standby light blinking error code',
      'Lines or distortion on display / double image',
      'HDMI ports dead after lightning or power surge',
      'Wi-Fi / Smart OS stuck in boot loop'
    ],
    typicalBrands: ['Samsung', 'LG', 'Sony Bravia', 'TCL', 'Hisense', 'Vitron', 'Syinix'],
    baseEstimatedCostKsh: 3600,
    popular: true
  },
  {
    id: 'cooker-oven',
    name: 'Electric Cooker, Oven & Hob',
    category: 'appliances',
    categoryLabel: 'Kitchen & Home Appliances',
    description: 'Oven heating elements, thermostat, solid hotplates, induction coils, safety switches.',
    commonIssues: [
      'Oven temperature not regulating / burning baked food',
      'Top hotplate coil not turning red / dead',
      'Digital timer or display not lighting up',
      'Oven fan making loud rattling noise',
      'Trips the heavy appliance breaker when turned to max'
    ],
    typicalBrands: ['Ramtons', 'Von Hotpoint', 'Mika', 'Bosch', 'Ariston', 'Beko'],
    baseEstimatedCostKsh: 3000,
    popular: true
  },
  {
    id: 'washing-machine',
    name: 'Automatic Washing Machine (Front / Top Load)',
    category: 'appliances',
    categoryLabel: 'Kitchen & Home Appliances',
    description: 'Drum motor, water inlet valves, drainage pump, PCB board, belt, door lock.',
    commonIssues: [
      'Drum not spinning / clothes soaking wet',
      'Water not draining out (drain pump clogged or burnt)',
      'Violent shaking / loud banging during spin cycle',
      'Door error lock (E40 / dE) preventing opening',
      'Water leaking from detergent drawer or underneath'
    ],
    typicalBrands: ['LG Inverter Direct Drive', 'Samsung EcoBubble', 'Bosch', 'Ramtons', 'Whirlpool'],
    baseEstimatedCostKsh: 4000,
    popular: true
  },
  {
    id: 'microwave',
    name: 'Microwave Oven',
    category: 'appliances',
    categoryLabel: 'Kitchen & Home Appliances',
    description: 'Magnetron heating tube, high voltage diode, turntable motor, door interlock.',
    commonIssues: [
      'Turns on and spins but food comes out cold',
      'Sparks and crackling sounds inside cavity',
      'Turntable glass plate not rotating',
      'Keypad buttons unresponsive',
      'Smoke or electrical burning smell'
    ],
    typicalBrands: ['Ramtons', 'Samsung', 'LG', 'Von', 'Panasonic'],
    baseEstimatedCostKsh: 2000
  },
  {
    id: 'laptop-repair',
    name: 'Laptops & Notebooks',
    category: 'appliances',
    categoryLabel: 'Electronics & Computers',
    description: 'Hardware diagnostics, screen panel replacement, charging port fix, motherboard repair, and operating system recovery.',
    commonIssues: [
      'Screen cracked / black display / lines on screen',
      'Laptop not charging / loose power DC jack port',
      'Extremely slow / freezing / Windows OS boot loop',
      'Spilled liquid / keyboard keys not responding',
      'Battery swollen or draining in minutes',
      'Overheating / fan spinning loud and shutting down',
      'RAM / SSD storage upgrade and data recovery'
    ],
    typicalBrands: ['HP', 'Dell', 'Lenovo', 'Apple MacBook', 'Asus', 'Acer', 'Toshiba'],
    baseEstimatedCostKsh: 3000,
    popular: true
  },
  {
    id: 'computer-desktop',
    name: 'Computers & Desktop PCs',
    category: 'appliances',
    categoryLabel: 'Electronics & Computers',
    description: 'All-in-One and tower PC diagnostics, power supply unit (PSU) fix, motherboard, CPU cooling, and system re-installation.',
    commonIssues: [
      'PC powers on but no signal output to monitor',
      'Power supply unit (PSU) burnt / zero power',
      'Blue Screen of Death (BSOD) / restarting randomly',
      'Heavy dust buildup / processor overheating',
      'Hard drive clicking / corrupted OS boot failure',
      'Dedicated graphics card (GPU) or RAM fault'
    ],
    typicalBrands: ['HP', 'Dell', 'Lenovo', 'Custom Desktop PC', 'Apple iMac', 'Acer'],
    baseEstimatedCostKsh: 3000,
    popular: true
  },
  {
    id: 'phone-repair',
    name: 'Smartphones & Mobile Phones',
    category: 'appliances',
    categoryLabel: 'Electronics & Mobile Devices',
    description: 'Screen and OLED replacement, charging flex repair, battery replacement, water damage ultrasonic cleaning, and microphone fix.',
    commonIssues: [
      'Cracked glass / touch digitizer unresponsive',
      'Phone not charging / loose Type-C or Lightning port',
      'Battery dying fast / swollen battery casing',
      'Microphone or loudspeaker not working during calls',
      'Water damaged phone dropped in liquid',
      'Stuck on startup logo / phone software bricked'
    ],
    typicalBrands: ['Samsung Galaxy', 'Apple iPhone', 'Tecno', 'Infinix', 'Oppo', 'Xiaomi / Redmi', 'Huawei', 'Vivo'],
    baseEstimatedCostKsh: 2000,
    popular: true
  },

  // --- WATER PUMPS & MOTOR SYSTEMS ---
  {
    id: 'borehole-pump',
    name: 'Borehole Submersible Pump & Control Box',
    category: 'pumps',
    categoryLabel: 'Water Pumps & Motors',
    description: 'Deep well submersible pumps, motor starters, run capacitor, thermal overload.',
    commonIssues: [
      'Control box tripping overload relay button',
      'Pump humming but not lifting water to tank',
      'Start capacitor swollen or blown',
      'Phase failure relay tripped',
      'Low insulation resistance / pump motor winding burnt'
    ],
    typicalBrands: ['Dayliff (Davis & Shirtliff)', 'Pedrollo', 'Grundfos', 'Shimge'],
    baseEstimatedCostKsh: 7000
  },
  {
    id: 'booster-pump',
    name: 'Domestic Booster Pump & Pressure Switch',
    category: 'pumps',
    categoryLabel: 'Water Pumps & Motors',
    description: 'Automatic pressure booster pump for domestic shower and roof tank pressure.',
    commonIssues: [
      'Pump runs continuously without shutting off',
      'Pressure switch clicking on and off rapidly',
      'Pump fails to start when tap is opened',
      'Water leaking from pump mechanical seal',
      'Air trapped in impeller chamber'
    ],
    typicalBrands: ['Dayliff', 'Pedrollo', 'Leo', 'Pentax'],
    baseEstimatedCostKsh: 3600
  },
  {
    id: 'float-switch',
    name: 'Automatic Water Level Controller & Float Switch',
    category: 'pumps',
    categoryLabel: 'Water Pumps & Motors',
    description: 'Overhead and underground tank water level sensors, magnetic contactors.',
    commonIssues: [
      'Tank overflowing onto roof / float switch not cutting power',
      'Water finished in tank but pump fails to turn on',
      'Wiring corroded by water exposure',
      'Contactor coil stuck in closed position'
    ],
    typicalBrands: ['Dayliff Float', 'Mac3', 'Chint Contactor', 'Schneider Contactor'],
    baseEstimatedCostKsh: 2400
  }
];

// ==========================================
// ALL 47 COUNTIES OF KENYA (OFFICIAL FIRST SCHEDULE CONSTITUTION)
// ==========================================
export interface KenyaCounty {
  code: string;
  name: string;
  capital: string;
  prominentTowns: string[];
}

export const KENYA_COUNTIES: KenyaCounty[] = [
  { code: '001', name: 'Mombasa', capital: 'Mombasa', prominentTowns: ['Nyali', 'Bamburi', 'Tudor', 'Kizingo', 'Likoni', 'Changamwe', 'Mombasa Island CBD'] },
  { code: '002', name: 'Kwale', capital: 'Kwale', prominentTowns: ['Diani Beach', 'Ukunda', 'Msambweni', 'Kinango', 'Lunga Lunga'] },
  { code: '003', name: 'Kilifi', capital: 'Kilifi', prominentTowns: ['Malindi', 'Watamu', 'Kilifi Town', 'Mtwapa', 'Mariakani', 'Gede'] },
  { code: '004', name: 'Tana River', capital: 'Hola', prominentTowns: ['Hola', 'Madogo', 'Bura', 'Garsen'] },
  { code: '005', name: 'Lamu', capital: 'Lamu', prominentTowns: ['Lamu Island', 'Shela', 'Mpeketoni', 'Mokowe', 'Witu'] },
  { code: '006', name: 'Taita–Taveta', capital: 'Mwatate', prominentTowns: ['Voi', 'Wundanyi', 'Taveta', 'Mwatate'] },
  { code: '007', name: 'Garissa', capital: 'Garissa', prominentTowns: ['Garissa Town', 'Madogo', 'Dadaab', 'Masalani'] },
  { code: '008', name: 'Wajir', capital: 'Wajir', prominentTowns: ['Wajir Town', 'Habaswein', 'Tarbaj', 'Eldas', 'Bute'] },
  { code: '009', name: 'Mandera', capital: 'Mandera', prominentTowns: ['Mandera Town', 'El Wak', 'Rhamu', 'Takaba'] },
  { code: '010', name: 'Marsabit', capital: 'Marsabit', prominentTowns: ['Marsabit Town', 'Moyale', 'Sololo', 'Laisamis', 'North Horr'] },
  { code: '011', name: 'Isiolo', capital: 'Isiolo', prominentTowns: ['Isiolo Town', 'Garbatulla', 'Merti', 'Oldonyiro'] },
  { code: '012', name: 'Meru', capital: 'Meru', prominentTowns: ['Meru Town', 'Makutano', 'Nkubu', 'Maua', 'Timau', 'Kianjai'] },
  { code: '013', name: 'Tharaka-Nithi', capital: 'Kathwana', prominentTowns: ['Chuka', 'Chogoria', 'Kathwana', 'Marimanti'] },
  { code: '014', name: 'Embu', capital: 'Embu', prominentTowns: ['Embu Town', 'Runyenjes', 'Siakago', 'Manyatta', 'Kiritiri'] },
  { code: '015', name: 'Kitui', capital: 'Kitui', prominentTowns: ['Kitui Town', 'Mwingi', 'Mutomo', 'Kwa Vonza', 'Kibwezi Axis'] },
  { code: '016', name: 'Machakos', capital: 'Machakos', prominentTowns: ['Machakos Town', 'Syokimau', 'Athi River', 'Mlolongo', 'Kangundo', 'Tala'] },
  { code: '017', name: 'Makueni', capital: 'Wote', prominentTowns: ['Wote', 'Kibwezi', 'Mtito Andei', 'Emali', 'Makindu', 'Sultan Hamud'] },
  { code: '018', name: 'Nyandarua', capital: 'Ol Kalou', prominentTowns: ['Ol Kalou', 'Engineer', 'Njabini', 'Mairo Inya', 'Nyahururu Axis'] },
  { code: '019', name: 'Nyeri', capital: 'Nyeri', prominentTowns: ['Nyeri Town', 'Karatina', 'Othaya', 'Mukurwe-ini', 'Tetu', 'Chaka'] },
  { code: '020', name: 'Kirinyaga', capital: 'Kerugoya', prominentTowns: ['Kerugoya', 'Kutus', 'Sagana', 'Wang\'uru (Mwea)', 'Kagio'] },
  { code: '021', name: 'Murang\'a', capital: 'Murang\'a', prominentTowns: ['Murang\'a Town', 'Kenol', 'Thika Greens', 'Kangema', 'Maragua', 'Kirwara'] },
  { code: '022', name: 'Kiambu', capital: 'Kiambu', prominentTowns: ['Thika', 'Ruiru', 'Ruaka', 'Kikuyu', 'Kiambu Town', 'Limuru', 'Juja', 'Githunguri'] },
  { code: '023', name: 'Turkana', capital: 'Lodwar', prominentTowns: ['Lodwar', 'Kakuma', 'Lokichogio', 'Kalokol', 'Lokichar'] },
  { code: '024', name: 'West Pokot', capital: 'Kapenguria', prominentTowns: ['Kapenguria', 'Makutano', 'Chepareria', 'Sigor'] },
  { code: '025', name: 'Samburu', capital: 'Maralal', prominentTowns: ['Maralal', 'Baragoi', 'Wamba', 'Archer\'s Post'] },
  { code: '026', name: 'Trans Nzoia', capital: 'Kitale', prominentTowns: ['Kitale', 'Kiminini', 'Endebess', 'Saboti'] },
  { code: '027', name: 'Uasin Gishu', capital: 'Eldoret', prominentTowns: ['Eldoret CBD', 'Elgon View', 'Pioneer', 'Kapseret', 'Huruma', 'Langas'] },
  { code: '028', name: 'Elgeyo-Marakwet', capital: 'Iten', prominentTowns: ['Iten', 'Kapsowar', 'Tambach', 'Chepkorio'] },
  { code: '029', name: 'Nandi', capital: 'Kapsabet', prominentTowns: ['Kapsabet', 'Nandi Hills', 'Mosoriot', 'Kilibwoni', 'Kobujoi'] },
  { code: '030', name: 'Baringo', capital: 'Kabarnet', prominentTowns: ['Kabarnet', 'Eldama Ravine', 'Marigat', 'Mogotio'] },
  { code: '031', name: 'Laikipia', capital: 'Rumuruti', prominentTowns: ['Nanyuki', 'Nyahururu', 'Rumuruti', 'Doldol', 'Kinamba'] },
  { code: '032', name: 'Nakuru', capital: 'Nakuru', prominentTowns: ['Nakuru CBD', 'Milimani', 'Section 58', 'Naivasha', 'Gilgil', 'Molo', 'Njoro'] },
  { code: '033', name: 'Narok', capital: 'Narok', prominentTowns: ['Narok Town', 'Kilgoris', 'Ololulung\'a', 'Maasai Mara Axis', 'Nairagie Enkare'] },
  { code: '034', name: 'Kajiado', capital: 'Kajiado', prominentTowns: ['Kitengela', 'Ngong', 'Ongata Rongai', 'Kiserian', 'Kajiado Town', 'Isinya', 'Namanga'] },
  { code: '035', name: 'Kericho', capital: 'Kericho', prominentTowns: ['Kericho Town', 'Litein', 'Kapsoit', 'Kipkelion', 'Londiani'] },
  { code: '036', name: 'Bomet', capital: 'Bomet', prominentTowns: ['Bomet Town', 'Sotik', 'Silibwet', 'Longisa', 'Mulot'] },
  { code: '037', name: 'Kakamega', capital: 'Kakamega', prominentTowns: ['Kakamega Town', 'Mumias', 'Lurambi', 'Malava', 'Khwisero', 'Shinyalu'] },
  { code: '038', name: 'Vihiga', capital: 'Mbale', prominentTowns: ['Mbale', 'Chavakali', 'Luanda', 'Hamisi', 'Majengo'] },
  { code: '039', name: 'Bungoma', capital: 'Bungoma', prominentTowns: ['Bungoma Town', 'Webuye', 'Kimilili', 'Chwele', 'Sirisia', 'Malakisi'] },
  { code: '040', name: 'Busia', capital: 'Busia', prominentTowns: ['Busia Town', 'Malaba Border', 'Nambale', 'Port Victoria', 'Bumala'] },
  { code: '041', name: 'Siaya', capital: 'Siaya', prominentTowns: ['Siaya Town', 'Bondo', 'Ugunja', 'Yala', 'Usenge'] },
  { code: '042', name: 'Kisumu', capital: 'Kisumu', prominentTowns: ['Kisumu CBD', 'Milimani', 'Riat Hills', 'Kondele', 'Mamboleo', 'Ahero', 'Maseno'] },
  { code: '043', name: 'Homa Bay', capital: 'Homa Bay', prominentTowns: ['Homa Bay Town', 'Mbita', 'Oyugis', 'Kendu Bay', 'Ndhiwa'] },
  { code: '044', name: 'Migori', capital: 'Migori', prominentTowns: ['Migori Town', 'Isebania Border', 'Rongo', 'Kehancha', 'Awendo', 'Uriri'] },
  { code: '045', name: 'Kisii', capital: 'Kisii', prominentTowns: ['Kisii Town', 'Nyanchwa', 'Daraja Mbili', 'Suneka', 'Ogembo', 'Keroka'] },
  { code: '046', name: 'Nyamira', capital: 'Nyamira', prominentTowns: ['Nyamira Town', 'Keroka', 'Nyansiongo', 'Magwagwa', 'Ekerenyo'] },
  { code: '047', name: 'Nairobi', capital: 'Nairobi', prominentTowns: ['Westlands', 'Kilimani', 'Karen', 'Langata', 'Kasarani', 'South B & C', 'Eastlands', 'CBD'] }
];

export const KENYA_COUNTY_NAMES = KENYA_COUNTIES.map(c => `${c.code}. ${c.name}`);

// ALL 47 KENYA COUNTIES WITH PROMINENT RESIDENTIAL ESTATES & TOWNS
export const KENYA_ESTATES = [
  'Countrywide - Any Kenya County / Nationwide Dispatch',
  '001. Mombasa - Nyali, Bamburi, Tudor, Kizingo, Likoni & Island CBD',
  '002. Kwale - Diani Beach, Ukunda, Msambweni & Kinango',
  '003. Kilifi - Malindi, Watamu, Kilifi Town & Mtwapa',
  '004. Tana River - Hola, Madogo, Bura & Garsen',
  '005. Lamu - Lamu Island, Shela, Mpeketoni & Mokowe',
  '006. Taita–Taveta - Voi, Wundanyi, Taveta & Mwatate',
  '007. Garissa - Garissa Town, Madogo & Dadaab',
  '008. Wajir - Wajir Town, Habaswein & Eldas',
  '009. Mandera - Mandera Town, El Wak & Rhamu',
  '010. Marsabit - Marsabit Town, Moyale & Sololo',
  '011. Isiolo - Isiolo Town, Garbatulla & Merti',
  '012. Meru - Meru Town, Makutano, Nkubu, Maua & Timau',
  '013. Tharaka-Nithi - Chuka, Chogoria, Kathwana & Marimanti',
  '014. Embu - Embu Town, Runyenjes, Siakago & Manyatta',
  '015. Kitui - Kitui Town, Mwingi, Mutomo & Kwa Vonza',
  '016. Machakos - Machakos Town, Syokimau, Athi River, Mlolongo & Tala',
  '017. Makueni - Wote, Kibwezi, Mtito Andei, Emali & Makindu',
  '018. Nyandarua - Ol Kalou, Engineer, Mairo Inya & Nyahururu Axis',
  '019. Nyeri - Nyeri Town, Karatina, Othaya, Mukurwe-ini & Tetu',
  '020. Kirinyaga - Kerugoya, Kutus, Sagana, Wang\'uru & Kagio',
  '021. Murang\'a - Murang\'a Town, Kenol, Thika Greens & Kangema',
  '022. Kiambu - Thika, Ruiru, Ruaka, Kikuyu, Kiambu Town, Limuru & Juja',
  '023. Turkana - Lodwar, Kakuma, Lokichogio & Kalokol',
  '024. West Pokot - Kapenguria, Makutano & Chepareria',
  '025. Samburu - Maralal, Baragoi & Wamba',
  '026. Trans Nzoia - Kitale, Kiminini, Endebess & Saboti',
  '027. Uasin Gishu - Eldoret CBD, Elgon View, Pioneer, Kapseret & Huruma',
  '028. Elgeyo-Marakwet - Iten, Kapsowar & Tambach',
  '029. Nandi - Kapsabet, Nandi Hills, Mosoriot & Kilibwoni',
  '030. Baringo - Kabarnet, Eldama Ravine, Marigat & Mogotio',
  '031. Laikipia - Nanyuki, Nyahururu, Rumuruti & Doldol',
  '032. Nakuru - Nakuru CBD, Milimani, Section 58, Naivasha, Gilgil & Molo',
  '033. Narok - Narok Town, Kilgoris, Ololulung\'a & Maasai Mara',
  '034. Kajiado - Kitengela, Ngong, Ongata Rongai, Kiserian & Kajiado Town',
  '035. Kericho - Kericho Town, Litein, Kapsoit & Kipkelion',
  '036. Bomet - Bomet Town, Sotik, Silibwet & Longisa',
  '037. Kakamega - Kakamega Town, Mumias, Lurambi & Malava',
  '038. Vihiga - Mbale, Chavakali, Luanda, Hamisi & Majengo',
  '039. Bungoma - Bungoma Town, Webuye, Kimilili, Chwele & Sirisia',
  '040. Busia - Busia Town, Malaba Border, Nambale & Port Victoria',
  '041. Siaya - Siaya Town, Bondo, Ugunja, Yala & Usenge',
  '042. Kisumu - Kisumu CBD, Milimani, Riat Hills, Kondele & Mamboleo',
  '043. Homa Bay - Homa Bay Town, Mbita, Oyugis, Kendu Bay & Ndhiwa',
  '044. Migori - Migori Town, Isebania Border, Rongo, Kehancha & Awendo',
  '045. Kisii - Kisii Town, Nyanchwa, Daraja Mbili, Suneka & Ogembo',
  '046. Nyamira - Nyamira Town, Keroka, Nyansiongo & Magwagwa',
  '047. Nairobi - Westlands, Parklands, Kilimani, Kileleshwa & Lavington',
  '047. Nairobi - Karen, Langata, South B, South C, Madaraka & Nairobi West',
  '047. Nairobi - Kasarani, Roysambu, Thome, Zimmerman & Kahawa West',
  '047. Nairobi - Eastlands (Buruburu, Donholm, Umoja, Komarock & Embakasi)',
  '047. Nairobi - CBD, Ngara, Upper Hill, Community & Pangani'
];
