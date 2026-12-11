/**
 * Demo catalogue: real places, pickup points and routes, with fictional organisers.
 * `seatsLeft` is turned into capacity (= maxGroup) and seats already taken when seeding.
 * Photos come from seed-images/ (see credits.json); ratings come from SEED_REVIEWS.
 */
import type { Category, ItineraryDay } from './schema.ts';

type SeedOrganiser = {
  id: string;
  name: string;
  initials: string;
  tripsRun: number;
  since: number;
  verified: boolean;
  basedIn: string;
  about: string;
};

type SeedTrip = {
  id: string;
  title: string;
  destination: string;
  organiserId: string;
  categories: Category[];
  typeLabel: string;
  difficulty: 'Easy' | 'Moderate' | 'Difficult';
  price: number;
  days: number;
  pickupCity: string;
  pickupPoint: string;
  pickupTime: string;
  maxGroup: number;
  trekKm?: number;
  palette: string;
  highlight?: string;
  itinerary: ItineraryDay[];
  included: string[];
  excluded: string[];
  departures: { id: string; start: string; seatsLeft: number; leader?: { name: string; phone: string } }[];
};

export const SEED_ORGANISERS: Record<string, SeedOrganiser> = {
  'parvati-trails': {
    id: 'parvati-trails', name: 'Parvati Trails', initials: 'PT', tripsRun: 212, since: 2019, verified: true,
    basedIn: 'Kasol, Himachal Pradesh',
    about: 'A local team from the Parvati valley running small-group treks since 2019. Every trek leader grew up in the valley and holds a basic mountaineering certificate, and we camp only at sites that manage their waste.',
  },
  'garhwal-rovers': {
    id: 'garhwal-rovers', name: 'Garhwal Rovers', initials: 'GR', tripsRun: 148, since: 2018, verified: true,
    basedIn: 'Dehradun, Uttarakhand',
    about: 'Garhwali guides who have led winter treks around Chopta, Raithal and Lohajung for eight seasons. Groups are capped at 18, and every leader carries oxygen and a full first-aid kit.',
  },
  'himalayan-hikers': {
    id: 'himalayan-hikers', name: 'Himalayan Hikers Co.', initials: 'HH', tripsRun: 96, since: 2020, verified: true,
    basedIn: 'Manali, Himachal Pradesh',
    about: 'Backpacking trips across Kullu, Kinnaur and Spiti. We stay in homestays run by local families wherever we can, and our drivers have done the winter Spiti road for years.',
  },
  'dhauladhar-trails': {
    id: 'dhauladhar-trails', name: 'Dhauladhar Trails', initials: 'DT', tripsRun: 175, since: 2017, verified: true,
    basedIn: 'McLeod Ganj, Himachal Pradesh',
    about: 'Weekend treks in the Dhauladhar range, made for first-time trekkers. We walk at an easy pace, explain every part of the route, and keep one leader for every eight people.',
  },
  'wander-sisters': {
    id: 'wander-sisters', name: 'Wander Sisters', initials: 'WS', tripsRun: 64, since: 2021, verified: true,
    basedIn: 'New Delhi and Bengaluru',
    about: 'Women-only group trips led by women. Every trip has a woman trip leader and verified stays, and the trip group opens a week before you leave so you can meet everyone first.',
  },
  'sahyadri-squad': {
    id: 'sahyadri-squad', name: 'Sahyadri Squad', initials: 'SS', tripsRun: 310, since: 2016, verified: true,
    basedIn: 'Mumbai, Maharashtra',
    about: 'Night treks and fort trails in the Sahyadris every weekend, leaving from Mumbai and Pune. Head torches and first-aid are on us; you bring the energy.',
  },
  'western-ghats-co': {
    id: 'western-ghats-co', name: 'Western Ghats Co.', initials: 'WG', tripsRun: 128, since: 2019, verified: true,
    basedIn: 'Bengaluru, Karnataka',
    about: 'Weekend treks in the Western Ghats from Bengaluru. Forest department permits are sorted before you board, and our leaders are trained in wilderness first aid.',
  },
};

export const SEED_TRIPS: SeedTrip[] = [
  {
    id: 'kasol-kheerganga',
    title: 'Kasol – Kheerganga Trek',
    destination: 'Kasol',
    organiserId: 'parvati-trails',
    categories: ['trek', 'weekend', 'backpack'],
    typeLabel: 'Trek',
    difficulty: 'Moderate',
    price: 7999,
    days: 4,
    pickupCity: 'Delhi',
    pickupPoint: 'Majnu ka Tilla',
    pickupTime: '9:00 pm',
    maxGroup: 20,
    trekKm: 12,
    palette: 'sky',
    itinerary: [
      { title: 'Leave Delhi', body: 'Overnight Volvo from Majnu ka Tilla at 9:00 pm.' },
      { title: 'Kasol', body: 'Check in to camp, walk to Chalal village, bonfire night.' },
      { title: 'Kheerganga', body: '12 km trek from Barshaini, hot spring, camp at the top.' },
      { title: 'Head home', body: 'Trek down after breakfast, evening bus back to Delhi.' },
    ],
    included: ['Volvo both ways', '3 nights in camps', '6 meals', 'Trek leader, permits'],
    excluded: ['Meals on bus days', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'kk-1218', start: '2026-12-18', seatsLeft: 6, leader: { name: 'Karan Thakur', phone: '9816043210' } },
      { id: 'kk-1225', start: '2026-12-25', seatsLeft: 11 },
      { id: 'kk-0101', start: '2027-01-01', seatsLeft: 0 },
    ],
  },
  {
    id: 'chopta-tungnath',
    title: 'Chopta – Tungnath – Chandrashila',
    destination: 'Chopta',
    organiserId: 'garhwal-rovers',
    categories: ['trek', 'snow'],
    typeLabel: 'Trek',
    difficulty: 'Easy',
    price: 6499,
    days: 4,
    pickupCity: 'Delhi',
    pickupPoint: 'Kashmere Gate ISBT',
    pickupTime: '8:30 pm',
    maxGroup: 18,
    trekKm: 9,
    palette: 'peach',
    highlight: 'Snow likely',
    itinerary: [
      { title: 'Leave Delhi', body: 'Overnight tempo traveller from Kashmere Gate at 8:30 pm.' },
      { title: 'Chopta', body: 'Reach Chopta by afternoon, acclimatise, sunset at the meadows.' },
      { title: 'Tungnath and Chandrashila', body: 'Pre-dawn climb to Chandrashila for sunrise over the Chaukhamba range.' },
      { title: 'Head home', body: 'Drive back via Rishikesh, reach Delhi by late night.' },
    ],
    included: ['Transport both ways', '2 nights in camps', '6 meals', 'Trek leader, permits'],
    excluded: ['Meals on travel days', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'ct-1225', start: '2026-12-25', seatsLeft: 7 },
      { id: 'ct-0108', start: '2027-01-08', seatsLeft: 15 },
    ],
  },
  {
    id: 'kedarkantha',
    title: 'Kedarkantha Snow Trek',
    destination: 'Kedarkantha',
    organiserId: 'parvati-trails',
    categories: ['trek', 'snow'],
    typeLabel: 'Trek',
    difficulty: 'Moderate',
    price: 9999,
    days: 6,
    pickupCity: 'Dehradun',
    pickupPoint: 'Dehradun Railway Station',
    pickupTime: '7:00 am',
    maxGroup: 20,
    trekKm: 20,
    palette: 'snow',
    highlight: 'Snow likely',
    itinerary: [
      { title: 'Dehradun to Sankri', body: 'Scenic drive through Mussoorie and Purola to the base village.' },
      { title: 'Juda ka Talab', body: 'Trek through pine and oak forests to a frozen lake camp.' },
      { title: 'Kedarkantha base', body: 'Short climb to base camp with views of Swargarohini.' },
      { title: 'Summit day', body: 'Start at 3 am, summit at sunrise, descend to Hargaon.' },
      { title: 'Back to Sankri', body: 'Easy descent through the forest, celebration dinner.' },
      { title: 'Drive to Dehradun', body: 'Reach Dehradun by 6 pm.' },
    ],
    included: ['Transport from Dehradun', '5 nights stay', 'All meals on trek', 'Trek leader, permits', 'Micro-spikes and gaiters'],
    excluded: ['Travel to Dehradun', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'kd-0108', start: '2027-01-08', seatsLeft: 14, leader: { name: 'Deepak Rawat', phone: '9412098765' } },
      { id: 'kd-0122', start: '2027-01-22', seatsLeft: 18 },
    ],
  },
  {
    id: 'jibhi-jalori',
    title: 'Jibhi and Jalori Pass',
    destination: 'Jibhi',
    organiserId: 'himalayan-hikers',
    categories: ['weekend', 'backpack', 'trek'],
    typeLabel: 'Backpacking',
    difficulty: 'Easy',
    price: 7499,
    days: 4,
    pickupCity: 'Delhi',
    pickupPoint: 'Majnu ka Tilla',
    pickupTime: '8:00 pm',
    maxGroup: 16,
    trekKm: 6,
    palette: 'forest',
    itinerary: [
      { title: 'Leave Delhi', body: 'Overnight Volvo to Aut tunnel.' },
      { title: 'Jibhi', body: 'Check in to a wooden cottage, walk to Jibhi waterfall.' },
      { title: 'Jalori Pass and Serolsar', body: '6 km round trip through forest to Serolsar lake.' },
      { title: 'Head home', body: 'Visit Chehni Kothi, evening bus back to Delhi.' },
    ],
    included: ['Volvo both ways', '2 nights in cottages', '5 meals', 'Trip leader'],
    excluded: ['Meals on bus days', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'jj-0101', start: '2027-01-01', seatsLeft: 0 },
      { id: 'jj-0115', start: '2027-01-15', seatsLeft: 12 },
    ],
  },
  {
    id: 'triund',
    title: 'Triund Weekend Trek',
    destination: 'Triund',
    organiserId: 'dhauladhar-trails',
    categories: ['trek', 'weekend'],
    typeLabel: 'Trek',
    difficulty: 'Easy',
    price: 4999,
    days: 3,
    pickupCity: 'Delhi',
    pickupPoint: 'Majnu ka Tilla',
    pickupTime: '7:30 pm',
    maxGroup: 24,
    trekKm: 9,
    palette: 'meadow',
    itinerary: [
      { title: 'Leave Delhi', body: 'Overnight Volvo to McLeod Ganj.' },
      { title: 'Triund', body: '9 km trek from Dharamkot, tents at the ridge, stargazing.' },
      { title: 'Head home', body: 'Sunrise over the Dhauladhars, trek down, evening bus.' },
    ],
    included: ['Volvo both ways', '1 night in tents', '4 meals', 'Trek leader'],
    excluded: ['Meals on bus days', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'tr-1218', start: '2026-12-18', seatsLeft: 3, leader: { name: 'Tenzin Norbu', phone: '9418076543' } },
      { id: 'tr-1225', start: '2026-12-25', seatsLeft: 9 },
    ],
  },
  {
    id: 'brahmatal',
    title: 'Brahmatal Winter Trek',
    destination: 'Brahmatal',
    organiserId: 'garhwal-rovers',
    categories: ['trek', 'snow'],
    typeLabel: 'Trek',
    difficulty: 'Moderate',
    price: 9499,
    days: 6,
    pickupCity: 'Rishikesh',
    pickupPoint: 'Rishikesh bus stand',
    pickupTime: '6:00 am',
    maxGroup: 18,
    trekKm: 24,
    palette: 'lilac',
    itinerary: [
      { title: 'Rishikesh to Lohajung', body: 'Long drive along the Alaknanda.' },
      { title: 'Bekaltal', body: 'Forest trail to a quiet lake camp.' },
      { title: 'Brahmatal', body: 'Ridge walk with Trishul and Nanda Ghunti views.' },
      { title: 'Summit', body: 'Brahmatal top, back to camp.' },
      { title: 'Lohajung', body: 'Descend through rhododendron forest.' },
      { title: 'Drive to Rishikesh', body: 'Reach by evening.' },
    ],
    included: ['Transport from Rishikesh', '5 nights stay', 'All meals on trek', 'Trek leader, permits'],
    excluded: ['Travel to Rishikesh', 'Travel insurance', 'Personal expenses'],
    departures: [{ id: 'bt-0102', start: '2027-01-02', seatsLeft: 16 }],
  },
  {
    id: 'rishikesh-women',
    title: "Rishikesh Women's Weekend",
    destination: 'Rishikesh',
    organiserId: 'wander-sisters',
    categories: ['women', 'weekend'],
    typeLabel: 'Women-only',
    difficulty: 'Easy',
    price: 5499,
    days: 3,
    pickupCity: 'Delhi',
    pickupPoint: 'Akshardham Metro',
    pickupTime: '6:00 am',
    maxGroup: 14,
    palette: 'forest',
    itinerary: [
      { title: 'Delhi to Shivpuri', body: 'Morning drive, riverside camp, evening Ganga aarti.' },
      { title: 'Rafting and cliff jump', body: '16 km rafting stretch with certified guides.' },
      { title: 'Head home', body: 'Sunrise yoga, cafe walk in Tapovan, drive back.' },
    ],
    included: ['AC transport both ways', '2 nights in camps', '6 meals', 'Rafting with gear', 'Woman trip leader'],
    excluded: ['Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'rw-1219', start: '2026-12-19', seatsLeft: 8, leader: { name: 'Ishita Bhandari', phone: '9958034567' } },
      { id: 'rw-0109', start: '2027-01-09', seatsLeft: 12 },
    ],
  },
  {
    id: 'dayara-bugyal',
    title: 'Dayara Bugyal Winter Trek',
    destination: 'Dayara Bugyal',
    organiserId: 'garhwal-rovers',
    categories: ['trek', 'snow'],
    typeLabel: 'Trek',
    difficulty: 'Moderate',
    price: 8999,
    days: 6,
    pickupCity: 'Dehradun',
    pickupPoint: 'Dehradun Railway Station',
    pickupTime: '7:00 am',
    maxGroup: 18,
    trekKm: 22,
    palette: 'snow',
    highlight: 'Snow likely',
    itinerary: [
      { title: 'Dehradun to Raithal', body: 'Drive via Uttarkashi along the Bhagirathi to Raithal village (2,150 m).' },
      { title: 'Gui', body: 'Climb through oak and rhododendron forest to the Gui clearing.' },
      { title: 'Dayara Bugyal', body: 'Open snowfields with Bandarpoonch and Srikanth right in front of you.' },
      { title: 'Dayara top', body: 'Walk to the top of the meadow at sunrise, back to camp for lunch.' },
      { title: 'Back to Raithal', body: 'Descend via Gui, evening in the village homestay.' },
      { title: 'Drive to Dehradun', body: 'Reach Dehradun by 6 pm.' },
    ],
    included: ['Transport from Dehradun', '5 nights in camps and a homestay', 'All meals on trek', 'Trek leader, forest permits', 'Micro-spikes and gaiters'],
    excluded: ['Travel to Dehradun', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'dy-1226', start: '2026-12-26', seatsLeft: 10 },
      { id: 'dy-0116', start: '2027-01-16', seatsLeft: 16 },
      { id: 'dy-0206', start: '2027-02-06', seatsLeft: 18 },
    ],
  },
  {
    id: 'spiti-winter',
    title: 'Spiti Valley in Winter',
    destination: 'Spiti',
    organiserId: 'himalayan-hikers',
    categories: ['backpack', 'snow'],
    typeLabel: 'Road trip',
    difficulty: 'Moderate',
    price: 21999,
    days: 8,
    pickupCity: 'Delhi',
    pickupPoint: 'Majnu ka Tilla',
    pickupTime: '6:00 pm',
    maxGroup: 12,
    palette: 'lilac',
    highlight: 'Frozen rivers',
    itinerary: [
      { title: 'Leave Delhi', body: 'Overnight Volvo to Shimla.' },
      { title: 'Shimla to Kalpa', body: 'Drive along the Sutlej through Kinnaur, Kinner Kailash at sunset.' },
      { title: 'Kalpa to Tabo', body: 'Stop at Nako lake, then the 1,000-year-old Tabo monastery.' },
      { title: 'Tabo to Kaza', body: 'Dhankar monastery on its cliff, homestay in Kaza.' },
      { title: 'Around Kaza', body: 'Key Monastery, Kibber and the Chicham bridge, ibex spotting on the way.' },
      { title: 'Kaza to Kalpa', body: 'Back down the valley, frozen waterfalls along the road.' },
      { title: 'Kalpa to Shimla', body: 'Drive to Shimla, evening Volvo to Delhi.' },
      { title: 'Reach Delhi', body: 'Arrive at Majnu ka Tilla in the morning.' },
    ],
    included: ['Volvo Delhi–Shimla both ways', 'Tempo traveller with a driver who knows the snow roads', '6 nights in homestays and hotels', 'Breakfast and dinner', 'Trip leader, inner line permits'],
    excluded: ['Lunch', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'sp-0109', start: '2027-01-09', seatsLeft: 5 },
      { id: 'sp-0213', start: '2027-02-13', seatsLeft: 12 },
    ],
  },
  {
    id: 'kalsubai-night',
    title: 'Kalsubai Night Trek',
    destination: 'Kalsubai',
    organiserId: 'sahyadri-squad',
    categories: ['trek', 'weekend'],
    typeLabel: 'Night trek',
    difficulty: 'Moderate',
    price: 1899,
    days: 2,
    pickupCity: 'Mumbai',
    pickupPoint: 'Kasara station',
    pickupTime: '11:30 pm',
    maxGroup: 30,
    trekKm: 12,
    palette: 'peach',
    highlight: "Maharashtra's highest peak",
    itinerary: [
      { title: 'Kasara to Bari', body: 'Meet at Kasara station off the last local, drive to Bari village, start climbing at 2 am.' },
      { title: 'Sunrise at the top', body: 'Reach the 1,646 m summit for sunrise, breakfast in Bari, back at Kasara by 2 pm.' },
    ],
    included: ['Transport Kasara–Bari both ways', 'Breakfast and tea', 'Trek leader with a first-aid kit'],
    excluded: ['Train to Kasara', 'Dinner', 'Personal expenses'],
    departures: [
      { id: 'ks-1219', start: '2026-12-19', seatsLeft: 14 },
      { id: 'ks-1226', start: '2026-12-26', seatsLeft: 22 },
      { id: 'ks-0102', start: '2027-01-02', seatsLeft: 30 },
    ],
  },
  {
    id: 'kudremukh',
    title: 'Kudremukh Peak Trek',
    destination: 'Kudremukh',
    organiserId: 'western-ghats-co',
    categories: ['trek', 'weekend'],
    typeLabel: 'Trek',
    difficulty: 'Moderate',
    price: 5299,
    days: 3,
    pickupCity: 'Bengaluru',
    pickupPoint: 'Majestic bus stand',
    pickupTime: '9:30 pm',
    maxGroup: 20,
    trekKm: 20,
    palette: 'meadow',
    itinerary: [
      { title: 'Leave Bengaluru', body: 'Overnight sleeper bus to Mullodi via Kalasa.' },
      { title: 'Kudremukh summit', body: '20 km round trip through shola forest and grassland to the 1,894 m peak.' },
      { title: 'Head home', body: 'Overnight bus, back in Bengaluru by 6 am.' },
    ],
    included: ['AC sleeper bus both ways', '1 night in a Mullodi homestay', '4 meals', 'Trek leader, forest permit'],
    excluded: ['Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'km-1218', start: '2026-12-18', seatsLeft: 8 },
      { id: 'km-0108', start: '2027-01-08', seatsLeft: 15 },
      { id: 'km-0122', start: '2027-01-22', seatsLeft: 20 },
    ],
  },
  {
    id: 'gokarna-women',
    title: "Gokarna Women's Beach Trek",
    destination: 'Gokarna',
    organiserId: 'wander-sisters',
    categories: ['women', 'weekend', 'backpack'],
    typeLabel: 'Women-only',
    difficulty: 'Easy',
    price: 5999,
    days: 3,
    pickupCity: 'Bengaluru',
    pickupPoint: 'Yeshwanthpur station',
    pickupTime: '10:00 pm',
    maxGroup: 14,
    trekKm: 8,
    palette: 'peach',
    itinerary: [
      { title: 'Leave Bengaluru', body: 'Overnight train to Gokarna Road.' },
      { title: 'Beach trek', body: 'Cliff trail from Kudle to Om, Half Moon and Paradise beaches, swim, sunset at Om Beach.' },
      { title: 'Head home', body: 'Morning at Mahabaleshwar temple and Kotiteertha, evening train back.' },
    ],
    included: ['Sleeper train both ways', '1 night in a beach cottage', '4 meals', 'Boat back from Paradise Beach', 'Woman trip leader'],
    excluded: ['Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'gw-1225', start: '2026-12-25', seatsLeft: 6, leader: { name: 'Ananya Rao', phone: '9845067890' } },
      { id: 'gw-0115', start: '2027-01-15', seatsLeft: 12 },
    ],
  },
];

type SeedReview = { tripId: string; author: string; city: string; rating: number; tripDate: string; body: string };

/** Reviews from earlier departures. Brahmatal and Kudremukh are new on Compass, so they have none. */
export const SEED_REVIEWS: SeedReview[] = [
  { tripId: 'kasol-kheerganga', author: 'Priya N.', city: 'Delhi', rating: 5, tripDate: '2026-10-23', body: 'Leaders knew every turn of the trail and kept the group together. The hot spring at the top after 12 km was worth every step, and the camps were clean.' },
  { tripId: 'kasol-kheerganga', author: 'Rahul S.', city: 'Gurugram', rating: 5, tripDate: '2026-11-06', body: 'My first trek and I never felt lost. They checked on the slower walkers all the way up. Pickup at Majnu ka Tilla was on time.' },
  { tripId: 'kasol-kheerganga', author: 'Ananya K.', city: 'Noida', rating: 4, tripDate: '2026-10-09', body: 'Beautiful trail through the pine forest. The Volvo back was two hours late, but the trip itself was great.' },
  { tripId: 'kasol-kheerganga', author: 'Vikram P.', city: 'Chandigarh', rating: 5, tripDate: '2026-11-13', body: 'Bonfire night in Kasol and sunrise at Kheerganga were the highlights. Small enough group to actually make friends.' },
  { tripId: 'kasol-kheerganga', author: 'Sana M.', city: 'Delhi', rating: 4, tripDate: '2026-05-15', body: 'Well organised. Bring proper shoes, the last stretch is muddy. The sleeping bags they gave were warm.' },

  { tripId: 'chopta-tungnath', author: 'Arjun R.', city: 'Delhi', rating: 5, tripDate: '2026-03-06', body: 'Chandrashila at sunrise with the whole Chaukhamba range lit up. The leader made us start at 4 am and he was right.' },
  { tripId: 'chopta-tungnath', author: 'Meera J.', city: 'Faridabad', rating: 5, tripDate: '2026-02-20', body: 'Snow from Chopta all the way to Tungnath. Micro-spikes were provided, which made a big difference.' },
  { tripId: 'chopta-tungnath', author: 'Karthik V.', city: 'Gurugram', rating: 4, tripDate: '2026-11-20', body: 'Easy trek, perfect for a long weekend. The drive is long, so sleep on the way up.' },
  { tripId: 'chopta-tungnath', author: 'Nisha T.', city: 'Delhi', rating: 5, tripDate: '2026-04-10', body: 'Very caring team. One of us got a headache near the top and the leader walked her down slowly and stayed with her.' },

  { tripId: 'kedarkantha', author: 'Siddharth G.', city: 'Bengaluru', rating: 5, tripDate: '2026-01-09', body: 'Summit day was tough but well paced. Juda ka Talab frozen over was unreal. Best organised trek I have done.' },
  { tripId: 'kedarkantha', author: 'Ritika B.', city: 'Delhi', rating: 5, tripDate: '2026-01-23', body: 'Hot food and plenty of it, even at minus 8. Gaiters and spikes were provided, so nothing to rent.' },
  { tripId: 'kedarkantha', author: 'Aditya M.', city: 'Mumbai', rating: 5, tripDate: '2025-12-26', body: 'Flew into Dehradun and the pickup was easy. The leaders briefed us on altitude sickness on day one.' },
  { tripId: 'kedarkantha', author: 'Pooja L.', city: 'Lucknow', rating: 4, tripDate: '2026-02-06', body: 'Amazing views of Swargarohini. Toilet tents could be better, but that is understandable at that height.' },
  { tripId: 'kedarkantha', author: 'Harsh D.', city: 'Jaipur', rating: 5, tripDate: '2026-01-16', body: 'Did it with my brother. The group was 18 people but never felt crowded.' },
  { tripId: 'kedarkantha', author: 'Ira S.', city: 'Pune', rating: 5, tripDate: '2026-02-13', body: 'The Sankri homestay on the first night was lovely. Would trek with them again.' },

  { tripId: 'jibhi-jalori', author: 'Tanya G.', city: 'Delhi', rating: 5, tripDate: '2026-10-02', body: 'The wooden cottage in Jibhi felt like a postcard. The Serolsar lake walk is easy and very pretty.' },
  { tripId: 'jibhi-jalori', author: 'Rohan K.', city: 'Noida', rating: 4, tripDate: '2026-11-13', body: 'More of a getaway than a trek. Good for a first trip with friends.' },
  { tripId: 'jibhi-jalori', author: 'Shreya P.', city: 'Gurugram', rating: 5, tripDate: '2026-06-05', body: 'Chehni Kothi on the last day was a lovely surprise. The team was friendly and flexible.' },
  { tripId: 'jibhi-jalori', author: 'Aman J.', city: 'Delhi', rating: 4, tripDate: '2026-09-18', body: 'The bus to Aut was a bit cramped, but the stay and food made up for it.' },

  { tripId: 'triund', author: 'Kabir A.', city: 'Delhi', rating: 5, tripDate: '2026-10-16', body: 'Perfect first trek. The stars from the Triund ridge are something else.' },
  { tripId: 'triund', author: 'Neha R.', city: 'Ghaziabad', rating: 4, tripDate: '2026-11-06', body: 'The trail gets crowded on weekends, but our leader found a quieter spot to camp.' },
  { tripId: 'triund', author: 'Yash M.', city: 'Delhi', rating: 5, tripDate: '2026-03-27', body: 'Snowline Cafe after the ridge and the views of the Dhauladhars made the trip.' },
  { tripId: 'triund', author: 'Divya S.', city: 'Gurugram', rating: 4, tripDate: '2026-10-30', body: 'Good value for the price. Tents were basic but fine for one night.' },
  { tripId: 'triund', author: 'Manav C.', city: 'Noida', rating: 5, tripDate: '2026-04-24', body: 'Went with office colleagues and everyone loved it.' },

  { tripId: 'rishikesh-women', author: 'Aditi V.', city: 'Delhi', rating: 5, tripDate: '2026-10-10', body: 'Felt completely safe and looked after the whole time. Our trip leader was brilliant.' },
  { tripId: 'rishikesh-women', author: 'Kavya N.', city: 'Gurugram', rating: 5, tripDate: '2026-11-14', body: 'Rafting was so much fun, and the guides were patient with first-timers.' },
  { tripId: 'rishikesh-women', author: 'Simran K.', city: 'Noida', rating: 5, tripDate: '2026-09-26', body: 'Came alone and left with five new friends. The evening aarti was beautiful.' },
  { tripId: 'rishikesh-women', author: 'Lavanya R.', city: 'Delhi', rating: 4, tripDate: '2026-11-21', body: 'The camp was a little far from the river, but everything else was perfect.' },
  { tripId: 'rishikesh-women', author: 'Mehak S.', city: 'Faridabad', rating: 5, tripDate: '2026-03-14', body: 'Sunrise yoga by the Ganga was the best part. A wonderful group.' },

  { tripId: 'dayara-bugyal', author: 'Varun T.', city: 'Delhi', rating: 5, tripDate: '2026-01-17', body: 'The meadow under snow with Bandarpoonch right in front. Much quieter than Kedarkantha.' },
  { tripId: 'dayara-bugyal', author: 'Ishaan B.', city: 'Dehradun', rating: 4, tripDate: '2026-02-07', body: 'The Raithal homestay was cosy. The day 2 climb is steep, so take it slow.' },
  { tripId: 'dayara-bugyal', author: 'Prerna D.', city: 'Delhi', rating: 5, tripDate: '2025-12-27', body: 'The leaders are from the area and knew the trail in snow very well.' },

  { tripId: 'spiti-winter', author: 'Nikhil A.', city: 'Bengaluru', rating: 5, tripDate: '2026-02-14', body: 'Spiti in winter is another planet. The driver handled the icy roads calmly, and Key Monastery under snow was magical.' },
  { tripId: 'spiti-winter', author: 'Zoya H.', city: 'Delhi', rating: 5, tripDate: '2026-01-10', body: 'Homestays had heaters and hot food. We saw frozen waterfalls and a herd of ibex near Kibber.' },
  { tripId: 'spiti-winter', author: 'Gaurav S.', city: 'Chandigarh', rating: 4, tripDate: '2026-01-24', body: 'Bring good thermals, it hit minus 22 in Kaza. Very well run trip.' },

  { tripId: 'kalsubai-night', author: 'Omkar P.', city: 'Mumbai', rating: 5, tripDate: '2026-11-28', body: 'Reached the top just in time for sunrise. The ladders were busy, but the leader timed our start well.' },
  { tripId: 'kalsubai-night', author: 'Snehal K.', city: 'Thane', rating: 4, tripDate: '2026-10-24', body: 'Great value at this price. Breakfast in Bari village was simple and tasty.' },
  { tripId: 'kalsubai-night', author: 'Rohit D.', city: 'Pune', rating: 5, tripDate: '2026-11-14', body: 'Well organised night trek, with spare head torches for anyone who forgot one.' },
  { tripId: 'kalsubai-night', author: 'Ankita J.', city: 'Mumbai', rating: 4, tripDate: '2026-08-08', body: 'The monsoon climb was slippery but stunning. The team was careful at the iron ladders.' },

  { tripId: 'gokarna-women', author: 'Shruti M.', city: 'Bengaluru', rating: 5, tripDate: '2026-11-20', body: 'The cliff walk between the beaches was stunning, and our leader knew all the quiet spots.' },
  { tripId: 'gokarna-women', author: 'Pallavi R.', city: 'Mysuru', rating: 5, tripDate: '2026-10-23', body: 'Felt very safe on the overnight train with the group. Sunset at Om Beach is unforgettable.' },
  { tripId: 'gokarna-women', author: 'Deepa S.', city: 'Bengaluru', rating: 4, tripDate: '2026-12-04', body: 'Lovely weekend. The cottage was simple but right on the beach.' },
];
