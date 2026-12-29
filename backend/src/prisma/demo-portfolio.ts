/**
 * The demo portfolio: the landlords, buildings, units, residents and rent
 * history a visitor looks at first.
 *
 * Written out by hand rather than rolled at random, because random is what
 * gives a demo away: a "Mall" that is a townhouse, a Kileleshwa address in the
 * Industrial Area, a studio dearer than the three-bedroom next door. Every
 * building here has one kind of use, a neighbourhood it is really in, one asking
 * rent per kind of unit and a believable collection record.
 *
 * Names are invented and every email address is on `example.com`, so nothing
 * the app sends from a demo can reach a real person.
 */
import {
  AgreementStatus,
  AgreementType,
  DRTOrDRF,
  InvoiceStatus,
  JournalEntrySource,
  PaymentMethod,
  PaymentType,
  PrismaClient,
  ReceiptCategory,
  ReceiptTo,
  ReceiptType,
  TenantStatus,
  UnitStatus,
  type Landlord,
  type Property,
  type Tenant,
  type Unit,
} from '@prisma/client';
import { AccountingService } from '../modules/finance/accounting/accounting.service';
import { ACCOUNT_CODES } from '../modules/finance/accounting/chart-of-accounts';
import type { PrismaService } from './prisma.service';
import {
  getProfile,
  randomPhone,
  randomTaxId,
  type JurisdictionProfile,
} from './jurisdictions';
import { DEMO_MARKET_DATA } from './demo-markets';

/** Months of rent history, the current month included. */
export const HISTORY_MONTHS = 9;

interface UnitKind {
  code: string;
  name: string;
  bedrooms: number | null;
  bathrooms: number | null;
  areaSqFt: number;
  /** Asking rent per month in Kenyan shillings. */
  rent: number;
  count: number;
}

interface Building {
  name: string;
  area: string;
  city: string;
  road: string;
  category: 'residential' | 'commercial' | 'industrial';
  type: string;
  floors: number;
  landlord: number;
  /** How many units are waiting for a tenant. */
  vacant: number;
  units: UnitKind[];
}

const LANDLORDS: { name: string; company: boolean; bank: string }[] = [
  { name: 'Josephine Wambui Kariuki', company: false, bank: 'KCB Bank' },
  { name: 'Baraka Holdings Ltd', company: true, bank: 'Equity Bank' },
  { name: 'Daniel Kiprop Cheruiyot', company: false, bank: 'NCBA Bank' },
  { name: 'Mwangaza Properties Ltd', company: true, bank: 'Stanbic Bank' },
  { name: 'Fatuma Ali Hassan', company: false, bank: 'I&M Bank' },
  { name: 'Peter Omondi Ouma', company: false, bank: 'Co-operative Bank' },
  { name: 'Tumaini Family Trust', company: true, bank: 'Absa Bank' },
];

const home = (
  code: string,
  bedrooms: number,
  areaSqFt: number,
  rent: number,
  count: number,
): UnitKind => ({
  code,
  name: [
    'Bedsitter',
    'One Bedroom',
    'Two Bedroom',
    'Three Bedroom',
    'Four Bedroom',
  ][bedrooms],
  bedrooms,
  bathrooms: Math.max(1, bedrooms - (bedrooms > 1 ? 1 : 0)),
  areaSqFt,
  rent,
  count,
});

const space = (
  code: string,
  name: string,
  areaSqFt: number,
  rent: number,
  count: number,
): UnitKind => ({
  code,
  name,
  bedrooms: null,
  bathrooms: null,
  areaSqFt,
  rent,
  count,
});

// Residential first: the maintenance, facilities and utilities generators take
// the earliest properties, and those need people living in them.
const BUILDINGS: Building[] = [
  {
    name: 'Jacaranda Heights',
    area: 'Kilimani',
    city: 'Nairobi',
    road: 'Kindaruma Road',
    category: 'residential',
    type: 'apartment',
    floors: 8,
    landlord: 1,
    vacant: 2,
    units: [
      home('1B', 1, 620, 55_000, 8),
      home('2B', 2, 980, 80_000, 16),
      home('3B', 3, 1450, 115_000, 6),
    ],
  },
  {
    name: 'Acacia Court',
    area: 'South B',
    city: 'Nairobi',
    road: 'Plainsview Road',
    category: 'residential',
    type: 'apartment',
    floors: 5,
    landlord: 0,
    vacant: 1,
    units: [home('2B', 2, 850, 38_000, 14), home('3B', 3, 1150, 52_000, 6)],
  },
  {
    name: 'Mvuli Gardens',
    area: 'Kileleshwa',
    city: 'Nairobi',
    road: 'Othaya Road',
    category: 'residential',
    type: 'apartment',
    floors: 6,
    landlord: 3,
    vacant: 2,
    units: [home('2B', 2, 1100, 85_000, 12), home('3B', 3, 1600, 120_000, 12)],
  },
  {
    name: 'Kasarani Springs',
    area: 'Kasarani',
    city: 'Nairobi',
    road: 'Mwiki Road',
    category: 'residential',
    type: 'apartment',
    floors: 6,
    landlord: 5,
    vacant: 3,
    units: [
      home('BS', 0, 240, 9_500, 12),
      home('1B', 1, 420, 16_000, 24),
      home('2B', 2, 650, 24_000, 12),
    ],
  },
  {
    name: 'Olive Close',
    area: 'Lavington',
    city: 'Nairobi',
    road: 'Gitanga Road',
    category: 'residential',
    type: 'townhouse',
    floors: 2,
    landlord: 6,
    vacant: 0,
    units: [home('4B', 4, 2800, 230_000, 8)],
  },
  {
    name: 'Bahari View',
    area: 'Nyali',
    city: 'Mombasa',
    road: 'Links Road',
    category: 'residential',
    type: 'apartment',
    floors: 4,
    landlord: 4,
    vacant: 2,
    units: [home('1B', 1, 600, 30_000, 6), home('2B', 2, 950, 48_000, 10)],
  },
  {
    name: 'Flamingo Court',
    area: 'Milimani',
    city: 'Nakuru',
    road: 'Kanu Street',
    category: 'residential',
    type: 'apartment',
    floors: 4,
    landlord: 2,
    vacant: 1,
    units: [home('1B', 1, 500, 18_000, 8), home('2B', 2, 800, 28_000, 12)],
  },
  {
    name: 'Lakeview Residences',
    area: 'Milimani',
    city: 'Kisumu',
    road: 'Ring Road',
    category: 'residential',
    type: 'apartment',
    floors: 4,
    landlord: 5,
    vacant: 1,
    units: [home('2B', 2, 900, 32_000, 10), home('3B', 3, 1250, 45_000, 4)],
  },
  {
    name: 'Makutano Business Centre',
    area: 'Westlands',
    city: 'Nairobi',
    road: 'Waiyaki Way',
    category: 'commercial',
    type: 'office-space',
    floors: 7,
    landlord: 3,
    vacant: 2,
    units: [
      space('OFF-S', 'Office Suite', 650, 85_000, 8),
      space('OFF-L', 'Office Floor', 2200, 260_000, 5),
    ],
  },
  {
    name: 'Ngong Road Arcade',
    area: 'Kilimani',
    city: 'Nairobi',
    road: 'Ngong Road',
    category: 'commercial',
    type: 'retail-space',
    floors: 2,
    landlord: 1,
    vacant: 1,
    units: [
      space('SHOP', 'Shop', 300, 45_000, 12),
      space('REST', 'Restaurant Space', 1200, 150_000, 2),
    ],
  },
  {
    name: 'Enterprise Road Godowns',
    area: 'Industrial Area',
    city: 'Nairobi',
    road: 'Enterprise Road',
    category: 'industrial',
    type: 'warehouse',
    floors: 1,
    landlord: 6,
    vacant: 1,
    units: [space('GDN', 'Godown', 6000, 320_000, 6)],
  },
];

const BUSINESSES = [
  'Savanna Logistics Ltd',
  'Kijani Organics Ltd',
  'Pwani Travel Agency',
  'Brightpath Consultants',
  'Umoja Pharmacy',
  'Simba Hardware Supplies',
  'Nuru Solar Solutions',
  'Tamu Bakehouse',
  'Zawadi Fashions',
  'Mosaic Design Studio',
  'Highland Coffee Roasters',
  'Jirani Microfinance Ltd',
  'Twiga Freight Forwarders',
  'Kilele Outdoor Gear',
  'Amani Dental Clinic',
  'Ndovu Print Works',
  'Sokoni Fresh Grocers',
  'Fahari Advocates LLP',
  'Pendo Beauty Lounge',
  'Lengo Software Ltd',
  'Maji Safi Distributors',
  'Chui Security Systems',
  'Ukarimu Catering Co.',
  'Boma Furniture Ltd',
  'Rafiki Insurance Agency',
  'Shujaa Fitness Studio',
  'Karibu Opticians',
  'Mlima Engineering Ltd',
  'Asili Craft Exporters',
  'Tandaza Media',
  'Peponi Events',
  'Dira Accounting Services',
  'Heko Electronics',
];

/** How a resident behaves at rent time. */
type Payer = 'prompt' | 'late' | 'behind';

const pick = <T>(list: readonly T[]): T =>
  list[Math.floor(Math.random() * list.length)];
const between = (min: number, max: number): number =>
  min + Math.floor(Math.random() * (max - min + 1));

/** A day `monthOffset` months from the current one, at mid-morning UTC. */
function monthDay(monthOffset: number, day: number): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getFullYear(), now.getMonth() + monthOffset, day, 7),
  );
}

const yearMonth = (d: Date): string =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

const monthName = (d: Date): string =>
  d.toLocaleString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** An M-PESA confirmation code, or a bank or cheque reference. */
function paymentReference(method: PaymentMethod): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 8 }, () => pick([...chars])).join('');
  if (method === PaymentMethod.MPESA)
    return `T${pick([...'ABCDEFGHJK'])}${code}`;
  if (method === PaymentMethod.CHEQUE) return `CHQ-${between(100000, 999999)}`;
  return `FT${between(10000000, 99999999)}`;
}

/** Keep a converted rent looking like a price somebody would ask. */
function roundRent(value: number): number {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1) / 2;
  return Math.round(value / step) * step;
}

/** The same buildings, relocated, renamed and repriced for another market. */
function buildingsFor(profile: JurisdictionProfile): Building[] {
  if (profile.code === 'KE') return BUILDINGS;
  const market = DEMO_MARKET_DATA[profile.code];
  const kenya = getProfile('KE').monthlyRent;
  // The Kenyan two-bedrooms above average about 49,500.
  const scale = market
    ? market.twoBedroomRent / 49_500
    : (profile.monthlyRent.min + profile.monthlyRent.max) /
      (kenya.min + kenya.max);
  const local = market?.buildings;
  return BUILDINGS.map((building, index) => {
    const prefix =
      profile.propertyPrefixes[index % profile.propertyPrefixes.length];
    const suffix =
      profile.propertySuffixes[index % profile.propertySuffixes.length];
    return {
      ...building,
      ...(local?.[index] ?? {
        name: `${prefix} ${suffix}`,
        area: prefix,
        city: profile.cities[index % profile.cities.length],
        road: profile.streets[index % profile.streets.length],
      }),
      units: building.units.map((kind) => ({
        ...kind,
        rent: roundRent(kind.rent * scale),
      })),
    };
  });
}

export interface Portfolio {
  landlords: Landlord[];
  properties: Property[];
  units: Unit[];
  /** The units to let, with what is needed to let them. */
  lettings: {
    unit: Unit;
    property: Property;
    town: string;
    monthsOfDeposit: number;
  }[];
}

export async function createPortfolio(
  prisma: PrismaClient,
  organizationId: string,
  profile: JurisdictionProfile,
  /** Starts every code, so two demo organizations never share one. */
  codePrefix = 'ROHI',
): Promise<Portfolio> {
  const landlords: Landlord[] = [];
  const owners = DEMO_MARKET_DATA[profile.code]?.landlords ?? LANDLORDS;
  for (const [index, spec] of owners.entries()) {
    const slug = spec.name
      .toLowerCase()
      .replace(
        / \(pty\)| pvt| ltd| llc| family trust| family investments|^the /g,
        '',
      )
      .trim()
      .replace(/\s+/g, '.');
    landlords.push(
      await prisma.landlord.create({
        data: {
          code: `${codePrefix}-LL${String(index + 1).padStart(3, '0')}`,
          name: spec.name,
          email: `${slug}@example.com`,
          phone: randomPhone(profile),
          address: `P.O. Box ${between(1000, 60000)}, ${profile.cities[0]}`,
          bankName: 'bank' in spec ? String(spec.bank) : pick(profile.banks),
          bankBranch: pick(profile.bankBranches),
          accountNumber: String(between(1_000_000_000, 1_999_999_999)),
          accountName: spec.name,
          taxPin: randomTaxId(profile),
          vatRegistered: spec.company,
          organizationId,
        },
      }),
    );
  }

  const properties: Property[] = [];
  const units: Unit[] = [];
  const lettings: Portfolio['lettings'] = [];

  for (const [index, building] of buildingsFor(profile).entries()) {
    const code = `${codePrefix}-PROP-${String(index + 1).padStart(3, '0')}`;
    const property = await prisma.property.create({
      data: {
        code,
        name: building.name,
        estateArea: building.area,
        areaRegion: building.city,
        roadStreet: building.road,
        country: profile.name,
        landlordId: landlords[building.landlord].id,
        category: building.category,
        type: building.type,
        specification: 'multi-unit',
        numberOfFloors: building.floors,
        dateAcquired: monthDay(-between(36, 96), 1),
        notes: `${building.road}, ${building.area}, ${building.city}.`,
        mpesaPropertyPayNumber:
          profile.code === 'KE' ? String(between(200000, 899999)) : null,
        organizationId,
        // Utilities ride the rent invoice on every third building.
        bundleUtilitiesWithRent: index % 3 === 2,
      },
    });
    properties.push(property);

    const commercial = building.category !== 'residential';
    const total = building.units.reduce((sum, kind) => sum + kind.count, 0);
    const vacant = new Set<number>();
    while (vacant.size < building.vacant) vacant.add(between(1, total - 1));

    let position = 0;
    for (const kind of building.units) {
      const months = commercial ? 3 : (kind.bedrooms ?? 0) >= 2 ? 2 : 1;
      const unitType = await prisma.propertyUnitType.create({
        data: {
          propertyId: property.id,
          code: kind.code,
          name: kind.name,
          bedrooms: kind.bedrooms,
          bathrooms: kind.bathrooms,
        },
      });
      await prisma.propertyDepositRule.create({
        data: {
          unitTypeId: unitType.id,
          amount: 0,
          basis: 'RENT_MONTHS',
          months,
        },
      });

      for (let i = 0; i < kind.count; i += 1) {
        // Door numbers: floor letter and door, four or six to a floor.
        const perFloor = Math.max(1, Math.ceil(total / building.floors));
        const floor = Math.floor(position / perFloor);
        const door = `${'ABCDEFGH'[floor] ?? 'H'}${(position % perFloor) + 1}`;
        const isVacant = vacant.has(position);
        const unit = await prisma.unit.create({
          data: {
            code: `${code}-${door}`,
            name:
              building.type === 'townhouse'
                ? `House ${position + 1}`
                : commercial
                  ? `${kind.name} ${door}`
                  : `Apartment ${door}`,
            sequence: position + 1,
            propertyId: property.id,
            unitTypeId: unitType.id,
            baseRent: kind.rent,
            currency: profile.currency,
            areaSqFt: kind.areaSqFt,
            floor,
            bedrooms: kind.bedrooms,
            bathrooms: kind.bathrooms,
            status: isVacant ? UnitStatus.VACANT : UnitStatus.OCCUPIED,
          },
        });
        units.push(unit);
        if (!isVacant) {
          lettings.push({
            unit,
            property,
            town: building.city,
            monthsOfDeposit: months,
          });
        }
        position += 1;
      }
    }
  }

  return { landlords, properties, units, lettings };
}

export interface Tenancies {
  tenants: Tenant[];
  agreements: number;
  invoices: number;
  payments: number;
  receipts: number;
}

/**
 * Residents, their leases, and nine months of rent: billed on the 1st, paid the
 * way each resident tends to pay, and posted to the ledger through the same
 * methods the live app uses so the trial balance agrees with the registers.
 */
export async function createTenancies(
  prisma: PrismaClient,
  organizationId: string,
  profile: JurisdictionProfile,
  lettings: Portfolio['lettings'],
  codePrefix = 'ROHI',
  staff = ['Ruhi Finance', 'Rohi Operations', 'Rohi Admin'],
): Promise<Tenancies> {
  const ledger = new AccountingService(prisma as unknown as PrismaService);
  const currency = profile.currency;
  // Document numbers must not look like the ones the app issues to real clients.
  const tag = codePrefix.startsWith('DEMO-')
    ? codePrefix
    : `DEMO-${codePrefix}`;
  const usedNames = new Set<string>();
  const businesses = [
    ...(DEMO_MARKET_DATA[profile.code]?.businesses ?? BUSINESSES),
  ];
  const tenants: Tenant[] = [];
  const counts = { agreements: 0, invoices: 0, payments: 0, receipts: 0 };
  const now = new Date();

  const method = (commercial: boolean): PaymentMethod => {
    const roll = Math.random();
    if (commercial) {
      return roll < 0.75 ? PaymentMethod.BANK_TRANSFER : PaymentMethod.CHEQUE;
    }
    if (profile.code !== 'KE') {
      return roll < 0.7 ? PaymentMethod.BANK_TRANSFER : PaymentMethod.CARD;
    }
    return roll < 0.82 ? PaymentMethod.MPESA : PaymentMethod.BANK_TRANSFER;
  };

  /** A payment, what it settles, its receipt and its ledger entry. */
  const settle = async (args: {
    agreementId: string;
    tenant: Tenant;
    payer: string;
    landlordId: string;
    invoice: { id: string; invoiceNumber: string };
    particular: string;
    total: number;
    amount: number;
    date: Date;
    how: PaymentMethod;
    deposit?: boolean;
  }) => {
    const reference = paymentReference(args.how);
    const recordedBy = pick(staff);
    const payment = await prisma.payment.create({
      data: {
        agreementId: args.agreementId,
        invoiceId: args.invoice.id,
        paymentDate: args.date,
        amount: args.amount,
        currency,
        paymentMethod: args.how,
        paymentReference: reference,
        payee: args.payer,
        paidFrom: args.how === PaymentMethod.MPESA ? 'M-PESA' : 'Bank account',
        paidTo: 'Operating Account',
        paymentType: PaymentType.ApplyToBill,
        recordedBy,
        organizationId,
        allocations: {
          create: [{ invoiceId: args.invoice.id, amount: args.amount }],
        },
      },
    });
    counts.payments += 1;

    counts.receipts += 1;
    await prisma.receipt.create({
      data: {
        receiptId: `${tag}-REC-${yearMonth(args.date).replace('-', '')}-${String(counts.receipts).padStart(5, '0')}`,
        receiptType: ReceiptType.ApplyToInvoice,
        receiptCategory: args.deposit
          ? ReceiptCategory.General
          : ReceiptCategory.Rent,
        receivedFrom: args.payer,
        paymentMethod: args.how,
        recordingDate: args.date,
        amountReceived: args.amount,
        currency,
        tenantId: args.tenant.id,
        landlordId: args.landlordId,
        receiptTo: ReceiptTo.Landlord,
        drtOrDrf: DRTOrDRF.DirectReceipt,
        recordedBy,
        organizationId,
        payments: { connect: { id: payment.id } },
        receiptLines: {
          create: [
            {
              date: args.date,
              invNo: args.invoice.invoiceNumber,
              particular: args.particular,
              invoiceTotal: args.total,
              prevReceipts: 0,
              amtDue: args.total,
              payment: args.amount,
              newBalance: args.total - args.amount,
              whtTax: 0,
            },
          ],
        },
      },
    });

    await ledger.postPaymentReceived(
      {
        amount: args.amount,
        paymentDate: args.date,
        paymentMethod: args.how,
        reference,
        description: `Payment applied to invoice ${args.invoice.invoiceNumber}`,
        reliefAccountCode: args.deposit
          ? ACCOUNT_CODES.SECURITY_DEPOSITS_RECEIVABLE
          : ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
        source: JournalEntrySource.PAYMENT,
        sourceRef: { type: 'PAYMENT', id: payment.id },
      },
      organizationId,
    );
  };

  for (const [index, letting] of lettings.entries()) {
    const { unit, property } = letting;
    const commercial = property.category !== 'residential';
    const serial = String(index + 1).padStart(4, '0');

    // The first resident is the portal login, so theirs is a clean, full record.
    const roll = Math.random();
    const payer: Payer =
      index === 0 || roll < 0.82 ? 'prompt' : roll < 0.95 ? 'late' : 'behind';

    // How many months a resident who has fallen behind is behind by.
    const arrearsMonths = between(1, 3);

    let surname: string;
    let otherNames = '';
    let emailName: string;
    if (commercial) {
      surname = businesses.shift() ?? `Unit ${serial} Enterprises`;
      emailName = `accounts@${surname.toLowerCase().replace(/[^a-z]/g, '')}`;
    } else {
      do {
        otherNames = pick(profile.firstNames);
        surname = pick(profile.lastNames);
      } while (usedNames.has(`${otherNames} ${surname}`));
      usedNames.add(`${otherNames} ${surname}`);
      emailName = `${otherNames}.${surname}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[^a-z.]/g, '');
    }
    const fullName = commercial ? surname : `${otherNames} ${surname}`;

    const tenant = await prisma.tenant.create({
      data: {
        accountNumber: `${codePrefix}-TEN-${serial}`,
        code: `${codePrefix}-T${serial}`,
        tenantType: commercial ? 'Company' : 'Individual',
        surname,
        otherNames,
        email: commercial
          ? `${emailName}.example.com`
          : `${emailName}@example.com`,
        phone: randomPhone(profile),
        town: letting.town,
        country: profile.name,
        taxPin: randomTaxId(profile),
        status: TenantStatus.ACTIVE,
        organizationId,
      },
    });
    tenants.push(tenant);

    // Most residents have been in place a while; some moved in this year.
    const monthsAgo =
      index === 0
        ? 20
        : Math.random() < 0.75
          ? between(HISTORY_MONTHS, 40)
          : between(0, HISTORY_MONTHS - 1);
    const startDate = monthDay(-monthsAgo, 1);
    // Fixed terms run in whole years from the start date and have not yet
    // lapsed; a third of the homes are let month to month.
    const termYears = commercial ? between(3, 6) : 1;
    const rolling = !commercial && Math.random() < 0.35;
    const endDate = rolling
      ? null
      : monthDay(
          -monthsAgo +
            12 * termYears * Math.ceil((monthsAgo + 1) / (12 * termYears)),
          0,
        );
    const rent = Number(unit.baseRent);
    const deposit = rent * letting.monthsOfDeposit;

    const agreement = await prisma.agreement.create({
      data: {
        code: `${codePrefix}-RA-${serial}`,
        unitId: unit.id,
        tenantId: tenant.id,
        agreementType: commercial ? AgreementType.LEASE : AgreementType.RENTAL,
        startDate,
        endDate,
        termMonths: rolling ? null : 12 * termYears,
        rentAmount: rent,
        currency,
        paymentDay: 1,
        securityDeposit: deposit,
        noticePeriodDays: commercial ? 90 : 30,
        status: AgreementStatus.ACTIVE,
        organizationId,
      },
    });
    counts.agreements += 1;

    const common = {
      agreementId: agreement.id,
      landlordId: property.landlordId!,
      billTo: fullName,
      currency,
      organizationId,
    };
    const receiptFrom = {
      agreementId: agreement.id,
      tenant,
      payer: fullName,
      landlordId: property.landlordId!,
    };

    const depositInvoice = await prisma.invoice.create({
      data: {
        ...common,
        invoiceNumber: `${tag}-INV-DEP-${serial}`,
        issueDate: startDate,
        dueDate: startDate,
        amount: deposit,
        totalAmount: deposit,
        paidAmount: deposit,
        balanceAmount: 0,
        transactionClass: 'DEPOSIT',
        status: InvoiceStatus.PAID,
        memo: `Security deposit for agreement ${agreement.code}`,
        invoiceItems: {
          create: [
            {
              description: `Security deposit: ${unit.name}`,
              revenueExpenseItem: 'Deposit',
              quantity: 1,
              unitPrice: deposit,
              amount: deposit,
            },
          ],
        },
      },
    });
    await ledger.postDepositCharged(
      {
        invoiceId: depositInvoice.id,
        invoiceNumber: depositInvoice.invoiceNumber,
        issueDate: startDate,
        amount: deposit,
      },
      organizationId,
    );
    await settle({
      ...receiptFrom,
      invoice: depositInvoice,
      particular: `Security deposit: ${unit.name}`,
      total: deposit,
      amount: deposit,
      date: startDate,
      how: method(commercial),
      deposit: true,
    });

    const billedMonths = Math.min(monthsAgo + 1, HISTORY_MONTHS);
    for (let back = billedMonths - 1; back >= 0; back -= 1) {
      const issueDate = monthDay(-back, 1);
      const dueDate = monthDay(-back, 5);

      // What this resident does about this month's rent.
      let paidOn: Date | null;
      let amount = rent;
      if (payer === 'prompt') {
        paidOn = monthDay(-back, between(1, 5));
      } else if (payer === 'late') {
        paidOn = monthDay(-back, between(7, 24));
      } else if (back >= arrearsMonths) {
        paidOn = monthDay(-back, between(10, 27));
      } else if (back === arrearsMonths - 1 && arrearsMonths > 1) {
        // The oldest month still open has had something paid towards it.
        paidOn = monthDay(-back, between(12, 27));
        amount = Math.round((rent * between(3, 6)) / 10 / 100) * 100;
      } else {
        paidOn = null;
      }
      if (!paidOn || paidOn > now) {
        paidOn = null;
        amount = 0;
      }

      const balance = rent - amount;
      const status =
        balance === 0
          ? InvoiceStatus.PAID
          : amount > 0
            ? InvoiceStatus.PARTIALLY_PAID
            : dueDate < now
              ? InvoiceStatus.OVERDUE
              : InvoiceStatus.PENDING;
      const serviceCharge = Math.round(rent * 0.1);

      counts.invoices += 1;
      const invoice = await prisma.invoice.create({
        data: {
          ...common,
          invoiceNumber: `${tag}-INV-${yearMonth(issueDate).replace('-', '')}-${String(counts.invoices).padStart(5, '0')}`,
          issueDate,
          dueDate,
          amount: rent,
          totalAmount: rent,
          paidAmount: amount,
          balanceAmount: balance,
          status,
          transactionClass: 'RENT',
          memo: `${monthName(issueDate)} rent, ${unit.name}, ${property.name}`,
          // Set so a recurring billing run does not bill the month twice.
          billingPeriod: yearMonth(issueDate),
          invoiceItems: {
            create: [
              {
                description: `Rent: ${unit.name}, ${monthName(issueDate)}`,
                revenueExpenseItem: 'Rent',
                quantity: 1,
                unitPrice: rent - serviceCharge,
                amount: rent - serviceCharge,
              },
              {
                description: 'Service charge: common areas and security',
                revenueExpenseItem: 'Service charge',
                quantity: 1,
                unitPrice: serviceCharge,
                amount: serviceCharge,
              },
            ],
          },
        },
      });
      await ledger.postInvoiceIssued(
        {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          issueDate,
          totalAmount: rent,
        },
        organizationId,
      );

      if (paidOn && amount > 0) {
        await settle({
          ...receiptFrom,
          invoice,
          particular: `Rent and service charge: ${unit.name}, ${monthName(issueDate)}`,
          total: rent,
          amount,
          date: paidOn,
          how: method(commercial),
        });
      }
    }
  }

  return { tenants, ...counts };
}
