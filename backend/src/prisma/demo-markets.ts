/**
 * Where each market's demo portfolio stands: real cities, neighbourhoods and
 * roads that belong together, so a visitor from there does not find a suburb in
 * the wrong city. Company and building names are invented.
 */
export interface DemoMarket {
  /** The demo organization's name. */
  organization: string;
  /** A typical month's rent for a two-bedroom flat, in the market's currency. */
  twoBedroomRent: number;
  landlords: { name: string; company: boolean }[];
  /**
   * One per building in the portfolio, in the same order: six apartment
   * blocks and houses, two more apartment blocks, offices, shops, warehouses.
   */
  buildings: { name: string; area: string; city: string; road: string }[];
  businesses: string[];
}

const person = (name: string) => ({ name, company: false });
const company = (name: string) => ({ name, company: true });
const at = (name: string, area: string, city: string, road: string) => ({
  name,
  area,
  city,
  road,
});

export const DEMO_MARKET_DATA: Record<string, DemoMarket> = {
  US: {
    organization: 'Harborline Property Group',
    twoBedroomRent: 2_100,
    landlords: [
      person('Margaret Ellison'),
      company('Cedar Point Holdings LLC'),
      person('Marcus Reyes'),
      company('Northbank Properties LLC'),
      person('Priya Raman'),
      person('Thomas Whitfield'),
      company('The Okafor Family Trust'),
    ],
    buildings: [
      at('The Linden', 'Mueller', 'Austin', 'Aldrich Street'),
      at('Maple Court', 'East Austin', 'Austin', 'East 6th Street'),
      at('Highland Gardens', 'Hyde Park', 'Austin', 'Duval Street'),
      at('Riverside Commons', 'Riverside', 'Austin', 'East Riverside Drive'),
      at('Tarrytown Row', 'Tarrytown', 'Austin', 'Exposition Boulevard'),
      at('Bayview Flats', 'Montrose', 'Houston', 'Westheimer Road'),
      at('Trinity Lofts', 'Bishop Arts', 'Dallas', 'North Bishop Avenue'),
      at('Alamo Terrace', 'Southtown', 'San Antonio', 'South Alamo Street'),
      at('Domain Office Centre', 'North Austin', 'Austin', 'Burnet Road'),
      at('South Congress Shops', 'SoCo', 'Austin', 'South Congress Avenue'),
      at('Airport Trade Park', 'Southeast Austin', 'Austin', 'Burleson Road'),
    ],
    businesses: [
      'Bluebonnet Logistics LLC',
      'Lone Oak Coffee',
      'Pecan Street Dental',
      'Brightline Consulting',
      'Hill Country Outfitters',
      'Verde Market',
      'Capitol Print Works',
      'Juniper Design Studio',
      'Sunbelt Solar Co.',
      'Barton Fitness',
      'Mesa Accounting Group',
      'Copperfield Legal PLLC',
    ],
  },
  GB: {
    organization: 'Alderway Lettings',
    twoBedroomRent: 1_900,
    landlords: [
      person('Helen Ashworth'),
      company('Kestrel Estates Ltd'),
      person('Imran Siddiqui'),
      company('Wharfside Holdings Ltd'),
      person('Siobhan Gallagher'),
      person('Robert Pemberton'),
      company('The Adeyemi Family Trust'),
    ],
    buildings: [
      at('Ashgrove House', 'Islington', 'London', 'Liverpool Road'),
      at('Brook Court', 'Walthamstow', 'London', 'Hoe Street'),
      at('Heathfield Mansions', 'Clapham', 'London', 'Abbeville Road'),
      at('Canal Wharf', 'Hackney', 'London', 'Mare Street'),
      at('Holland Mews', 'Kensington', 'London', 'Holland Park Road'),
      at(
        'Quayside Apartments',
        'Ancoats',
        'Manchester',
        'Great Ancoats Street',
      ),
      at('Chapel Yard', 'Jewellery Quarter', 'Birmingham', 'Vyse Street'),
      at('Harbour Rise', 'Clifton', 'Bristol', 'Whiteladies Road'),
      at('Foundry Exchange', 'Shoreditch', 'London', 'Curtain Road'),
      at('Market Parade', 'Didsbury', 'Manchester', 'Wilmslow Road'),
      at('Trafford Trade Units', 'Trafford Park', 'Manchester', 'Mosley Road'),
    ],
    businesses: [
      'Pennine Logistics Ltd',
      'Copper Kettle Coffee',
      'Albion Dental Practice',
      'Northgate Consulting',
      'Fellside Outdoor',
      'Greenleaf Grocers',
      'Inkwell Print Co.',
      'Lantern Design Studio',
      'Solstice Energy Ltd',
      'Ironworks Fitness',
      'Ledger & Vale Accountants',
      'Harcourt Solicitors LLP',
    ],
  },
  ZA: {
    organization: 'Protea Ridge Property Management',
    twoBedroomRent: 11_500,
    landlords: [
      person('Anneke van der Merwe'),
      company('Umhlanga Holdings (Pty) Ltd'),
      person('Sipho Dlamini'),
      company('Kloofside Properties (Pty) Ltd'),
      person('Fatima Essop'),
      person('Johan Pretorius'),
      company('The Mokoena Family Trust'),
    ],
    buildings: [
      at('Jacaranda Mews', 'Rosebank', 'Johannesburg', 'Bath Avenue'),
      at('Fynbos Court', 'Observatory', 'Cape Town', 'Lower Main Road'),
      at('Sandton Gardens', 'Morningside', 'Johannesburg', 'Rivonia Road'),
      at('Maboneng Lofts', 'Maboneng', 'Johannesburg', 'Fox Street'),
      at('Constantia Close', 'Constantia', 'Cape Town', 'Spaanschemat Road'),
      at('Marine Vista', 'Sea Point', 'Cape Town', 'Main Road'),
      at('Berea Heights', 'Berea', 'Durban', 'Musgrave Road'),
      at('Hatfield Place', 'Hatfield', 'Pretoria', 'Burnett Street'),
      at('Illovo Office Park', 'Illovo', 'Johannesburg', 'Oxford Road'),
      at('Kloof Street Arcade', 'Gardens', 'Cape Town', 'Kloof Street'),
      at(
        'Montague Industrial Park',
        'Montague Gardens',
        'Cape Town',
        'Montague Drive',
      ),
    ],
    businesses: [
      'Highveld Logistics (Pty) Ltd',
      'Karoo Coffee Roasters',
      'Bayside Dental',
      'Ubuntu Consulting',
      'Drakensberg Outdoor',
      'Harvest Table Grocers',
      'Signal Hill Print',
      'Indigo Design Studio',
      'Sunveld Solar',
      'Summit Fitness',
      'Naidoo & Botha Accountants',
      'Venter Attorneys',
    ],
  },
  AE: {
    organization: 'Sandbar Property Management',
    twoBedroomRent: 9_500,
    landlords: [
      person('Ahmed Al Mansoori'),
      company('Falcon Crest Holdings LLC'),
      person('Layla Haddad'),
      company('Gulf Lantern Properties LLC'),
      person('Ravi Menon'),
      person('Omar Al Suwaidi'),
      company('Noor Family Investments'),
    ],
    buildings: [
      at('Marina Crest', 'Dubai Marina', 'Dubai', 'Al Marsa Street'),
      at('Palm Court', 'Jumeirah Village Circle', 'Dubai', 'Al Khail Road'),
      at(
        'Burj View Residences',
        'Downtown',
        'Dubai',
        'Mohammed Bin Rashid Boulevard',
      ),
      at('Silicon Gardens', 'Silicon Oasis', 'Dubai', 'Academic City Road'),
      at('Mirdif Villas', 'Mirdif', 'Dubai', 'Tripoli Street'),
      at('Corniche Heights', 'Al Khalidiyah', 'Abu Dhabi', 'Corniche Road'),
      at('Reem Terraces', 'Al Reem Island', 'Abu Dhabi', 'Marina Square'),
      at('Majaz Waterfront', 'Al Majaz', 'Sharjah', 'Corniche Street'),
      at('Bay Square Offices', 'Business Bay', 'Dubai', 'Al Abraj Street'),
      at('Karama Parade', 'Al Karama', 'Dubai', 'Kuwait Street'),
      at('Quoz Industrial Units', 'Al Quoz', 'Dubai', 'Al Meydan Street'),
    ],
    businesses: [
      'Desert Route Logistics LLC',
      'Qahwa Corner Cafe',
      'Pearl Dental Clinic',
      'Meridian Consulting',
      'Dune Outdoor Trading',
      'Fresh Souk Grocers',
      'Sandstone Print',
      'Saffron Design Studio',
      'Helios Solar LLC',
      'Pulse Fitness',
      'Crescent Accounting',
      'Al Waha Legal Consultants',
    ],
  },
  IN: {
    organization: 'Gulmohar Estate Services',
    twoBedroomRent: 38_000,
    landlords: [
      person('Ananya Iyer'),
      company('Deccan Crest Holdings Pvt Ltd'),
      person('Vikram Malhotra'),
      company('Sahyadri Properties Pvt Ltd'),
      person('Zoya Khan'),
      person('Arjun Nair'),
      company('Mehta Family Trust'),
    ],
    buildings: [
      at('Gulmohar Residency', 'Indiranagar', 'Bengaluru', '100 Feet Road'),
      at('Lakeside Enclave', 'HSR Layout', 'Bengaluru', '27th Main Road'),
      at('Banyan Heights', 'Koramangala', 'Bengaluru', '80 Feet Road'),
      at('Tech Park Homes', 'Whitefield', 'Bengaluru', 'ITPL Main Road'),
      at('Palm Meadows Villas', 'Sadashivanagar', 'Bengaluru', 'Sankey Road'),
      at('Sea Breeze Towers', 'Bandra West', 'Mumbai', 'Hill Road'),
      at('Aundh Greens', 'Aundh', 'Pune', 'ITI Road'),
      at('Jubilee Terraces', 'Jubilee Hills', 'Hyderabad', 'Road Number 36'),
      at(
        'Residency Business Centre',
        'Ashok Nagar',
        'Bengaluru',
        'Residency Road',
      ),
      at('Linking Road Arcade', 'Khar West', 'Mumbai', 'Linking Road'),
      at('Peenya Industrial Sheds', 'Peenya', 'Bengaluru', 'Tumkur Road'),
    ],
    businesses: [
      'Coromandel Logistics Pvt Ltd',
      'Filter Kaapi House',
      'Smile Craft Dental',
      'Vistara Consulting',
      'Trailhead Outdoor',
      'Green Basket Grocers',
      'Akshara Print Works',
      'Rangoli Design Studio',
      'Surya Solar Pvt Ltd',
      'Core Strength Fitness',
      'Iyer & Shah Associates',
      'Lexpoint Legal LLP',
    ],
  },
};
