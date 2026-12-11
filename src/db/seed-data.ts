/**
 * Demo catalogue, identical to the mobile app's former mock data (src/data/catalog.ts),
 * so the app looks the same once it reads from the API.
 * `seatsLeft` is turned into capacity (= maxGroup) and seats already taken when seeding.
 */
import type { Category, ItineraryDay } from './schema.ts';

type SeedOrganiser = {
  id: string;
  name: string;
  initials: string;
  tripsRun: number;
  since: number;
  verified: boolean;
};

type SeedTrip = {
  id: string;
  title: string;
  destination: string;
  organiserId: string;
  categories: Category[];
  typeLabel: string;
  difficulty: 'Easy' | 'Moderate' | 'Difficult';
  rating: number;
  reviewCount: number;
  price: number;
  days: number;
  pickupCity: string;
  pickupPoint: string;
  pickupTime: string;
  maxGroup: number;
  trekKm?: number;
  palette: string;
  photoCount: number;
  highlight?: string;
  itinerary: ItineraryDay[];
  included: string[];
  excluded: string[];
  departures: { id: string; start: string; seatsLeft: number }[];
};

export const SEED_ORGANISERS: Record<string, SeedOrganiser> = {
  'parvati-trails': { id: 'parvati-trails', name: 'Parvati Trails', initials: 'PT', tripsRun: 212, since: 2019, verified: true },
  'garhwal-rovers': { id: 'garhwal-rovers', name: 'Garhwal Rovers', initials: 'GR', tripsRun: 148, since: 2018, verified: true },
  'himalayan-hikers': { id: 'himalayan-hikers', name: 'Himalayan Hikers Co.', initials: 'HH', tripsRun: 96, since: 2020, verified: true },
  'dhauladhar-trails': { id: 'dhauladhar-trails', name: 'Dhauladhar Trails', initials: 'DT', tripsRun: 175, since: 2017, verified: true },
  'wander-sisters': { id: 'wander-sisters', name: 'Wander Sisters', initials: 'WS', tripsRun: 64, since: 2021, verified: true },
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
    rating: 4.8,
    reviewCount: 126,
    price: 7999,
    days: 4,
    pickupCity: 'Delhi',
    pickupPoint: 'Majnu ka Tilla',
    pickupTime: '9:00 pm',
    maxGroup: 20,
    trekKm: 12,
    palette: 'sky',
    photoCount: 8,
    itinerary: [
      { title: 'Leave Delhi', body: 'Overnight Volvo from Majnu ka Tilla at 9:00 pm.' },
      { title: 'Kasol', body: 'Check in to camp, walk to Chalal village, bonfire night.' },
      { title: 'Kheerganga', body: '12 km trek from Barshaini, hot spring, camp at the top.' },
      { title: 'Head home', body: 'Trek down after breakfast, evening bus back to Delhi.' },
    ],
    included: ['Volvo both ways', '3 nights in camps', '6 meals', 'Trek leader, permits'],
    excluded: ['Meals on bus days', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'kk-1218', start: '2026-12-18', seatsLeft: 6 },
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
    rating: 4.7,
    reviewCount: 88,
    price: 6499,
    days: 4,
    pickupCity: 'Delhi',
    pickupPoint: 'Kashmere Gate ISBT',
    pickupTime: '8:30 pm',
    maxGroup: 18,
    trekKm: 9,
    palette: 'peach',
    photoCount: 6,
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
    rating: 4.9,
    reviewCount: 204,
    price: 9999,
    days: 6,
    pickupCity: 'Dehradun',
    pickupPoint: 'Dehradun Railway Station',
    pickupTime: '7:00 am',
    maxGroup: 20,
    trekKm: 20,
    palette: 'snow',
    photoCount: 10,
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
      { id: 'kd-0108', start: '2027-01-08', seatsLeft: 14 },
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
    rating: 4.6,
    reviewCount: 57,
    price: 7499,
    days: 4,
    pickupCity: 'Delhi',
    pickupPoint: 'Majnu ka Tilla',
    pickupTime: '8:00 pm',
    maxGroup: 16,
    trekKm: 6,
    palette: 'forest',
    photoCount: 7,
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
    rating: 4.5,
    reviewCount: 143,
    price: 4999,
    days: 3,
    pickupCity: 'Delhi',
    pickupPoint: 'Majnu ka Tilla',
    pickupTime: '7:30 pm',
    maxGroup: 24,
    trekKm: 9,
    palette: 'meadow',
    photoCount: 5,
    itinerary: [
      { title: 'Leave Delhi', body: 'Overnight Volvo to McLeod Ganj.' },
      { title: 'Triund', body: '9 km trek from Dharamkot, tents at the ridge, stargazing.' },
      { title: 'Head home', body: 'Sunrise over the Dhauladhars, trek down, evening bus.' },
    ],
    included: ['Volvo both ways', '1 night in tents', '4 meals', 'Trek leader'],
    excluded: ['Meals on bus days', 'Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'tr-1218', start: '2026-12-18', seatsLeft: 3 },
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
    rating: 0,
    reviewCount: 0,
    price: 9499,
    days: 6,
    pickupCity: 'Rishikesh',
    pickupPoint: 'Rishikesh bus stand',
    pickupTime: '6:00 am',
    maxGroup: 18,
    trekKm: 24,
    palette: 'lilac',
    photoCount: 6,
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
    rating: 4.8,
    reviewCount: 64,
    price: 5499,
    days: 3,
    pickupCity: 'Delhi',
    pickupPoint: 'Akshardham Metro',
    pickupTime: '6:00 am',
    maxGroup: 14,
    palette: 'forest',
    photoCount: 6,
    itinerary: [
      { title: 'Delhi to Shivpuri', body: 'Morning drive, riverside camp, evening Ganga aarti.' },
      { title: 'Rafting and cliff jump', body: '16 km rafting stretch with certified guides.' },
      { title: 'Head home', body: 'Sunrise yoga, cafe walk in Tapovan, drive back.' },
    ],
    included: ['AC transport both ways', '2 nights in camps', '6 meals', 'Rafting with gear', 'Woman trip leader'],
    excluded: ['Travel insurance', 'Personal expenses'],
    departures: [
      { id: 'rw-1219', start: '2026-12-19', seatsLeft: 8 },
      { id: 'rw-0109', start: '2027-01-09', seatsLeft: 12 },
    ],
  },
];
