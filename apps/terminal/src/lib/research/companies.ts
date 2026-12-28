// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The companies people write about, by the ticker they have in the US: the
 * S&P 500 and the ones next to it that traders ask about (December 2026).
 *
 * It says who "Carnival (CCL)" is, so that a name in a report can be pressed,
 * and that "(ICE)" behind an authority is no company. One that is missing is
 * only not pressable, and one that has left the market opens an empty chart.
 */
import { stockName } from '@pairlens/plugins/catalog'

const LIST = `
  A Agilent Technologies | AA Alcoa | AAL American Airlines | AAPL Apple |
  ABBV AbbVie | ABEV Ambev | ABNB Airbnb | ABT Abbott Laboratories |
  ACGL Arch Capital Group | ACHR Archer Aviation | ACN Accenture | ADBE Adobe |
  ADI Analog Devices | ADM Archer Daniels Midland |
  ADP Automatic Data Processing | ADSK Autodesk | AEE Ameren |
  AEM Agnico Eagle | AEO American Eagle | AEP American Electric Power |
  AFL Aflac | AFRM Affirm | AGNC AGNC | AI C3.ai |
  AIG American International Group | AIZ Assurant |
  AJG Arthur J. Gallagher & Co. | AKAM Akamai Technologies | ALAB Astera Labs |
  ALB Albemarle | ALGN Align Technology | ALK Alaska Air | ALL Allstate |
  ALLE Allegion | ALLY Ally | ALNY Alnylam | AMAT Applied Materials |
  AMBA Ambarella | AMC AMC | AMCR Amcor | AMD Advanced Micro Devices |
  AME Ametek | AMGN Amgen | AMKR Amkor | AMP Ameriprise Financial |
  AMT American Tower | AMZN Amazon | ANET Arista Networks |
  ANF Abercrombie & Fitch | AON Aon | AOS A. O. Smith | APA APA |
  APD Air Products | APH Amphenol | APO Apollo Global Management |
  APP AppLovin | APTV Aptiv | AR Antero Resources | ARES Ares Management |
  ARGX argenx | ARM Arm | ASML ASML | ASTS AST SpaceMobile | ATO Atmos Energy |
  AU AngloGold | AVAV AeroVironment | AVGO Broadcom | AVY Avery Dennison |
  AWK American Water Works | AXON Axon Enterprise | AXP American Express |
  AZN AstraZeneca | AZO AutoZone | B Barrick | BA Boeing | BABA Alibaba |
  BAC Bank of America | BAH Booz Allen | BALL Ball | BAX Baxter International |
  BBVA BBVA | BBY Best Buy | BCS Barclays | BDX Becton Dickinson |
  BE Bloom Energy | BEAM Beam | BEN Franklin Resources | BF.B Brown–Forman |
  BG Bunge Global | BHP BHP | BIDU Baidu | BIIB Biogen | BILI Bilibili |
  BILL Bill | BIRK Birkenstock | BKNG Booking Holdings | BKR Baker Hughes |
  BLDP Ballard | BLK BlackRock | BLSH Bullish | BMNR BitMine |
  BMO Bank of Montreal | BMY Bristol Myers Squibb | BN Brookfield |
  BNS Scotiabank | BNTX BioNTech | BNY BNY Mellon | BOX Box | BP BP |
  BR Broadridge Financial Solutions | BRK.B Berkshire Hathaway |
  BRO Brown & Brown | BROS Dutch Bros | BSX Boston Scientific | BTDR Bitdeer |
  BTI British American Tobacco | BUD AB InBev | BWXT BWX | BX Blackstone |
  BXP BXP | BYND Beyond Meat | C Citigroup | CACI CACI | CAH Cardinal Health |
  CARR Carrier Global | CASY Casey's | CAT Caterpillar | CAVA Cava |
  CB Chubb Limited | CBOE Cboe Global Markets | CBRE CBRE Group |
  CCI Crown Castle | CCJ Cameco | CCL Carnival | CDE Coeur |
  CDNS Cadence Design Systems | CDW CDW | CEG Constellation Energy |
  CELH Celsius | CENX Century Aluminum | CF CF Industries |
  CFG Citizens Financial Group | CG Carlyle | CHD Church & Dwight | CHRD Chord |
  CHRW C.H. Robinson | CHTR Charter Communications | CHWY Chewy | CI Cigna |
  CIEN Ciena | CIFR Cipher | CINF Cincinnati Financial | CL Colgate-Palmolive |
  CLF Cleveland-Cliffs | CLSK CleanSpark | CLX Clorox | CMCSA Comcast |
  CME CME Group | CMG Chipotle Mexican Grill | CMI Cummins | CMS CMS Energy |
  CNC Centene | CNI Canadian National | CNP CenterPoint Energy |
  CNQ Canadian Natural | COF Capital One | COHR Coherent | COIN Coinbase |
  COMP Compass | COO Cooper Companies | COP ConocoPhillips | COR Cencora |
  CORZ Core Scientific | COST Costco | CP Canadian Pacific | CPAY Corpay |
  CPNG Coupang | CPRT Copart | CPT Camden Property Trust |
  CQP Cheniere Energy Partners | CRCL Circle | CRDO Credo | CRH CRH |
  CRK Comstock | CRL Charles River Laboratories | CRM Salesforce | CROX Crocs |
  CRSP CRISPR | CRWD CrowdStrike | CRWV CoreWeave | CSCO Cisco |
  CSGP CoStar Group | CSX CSX | CTAS Cintas | CTSH Cognizant | CTVA Corteva |
  CVE Cenovus | CVNA Carvana | CVS CVS Health | CVX Chevron | CZR Caesars |
  D Dominion Energy | DAL Delta Air Lines | DASH DoorDash | DB Deutsche Bank |
  DD DuPont | DDOG Datadog | DE Deere & Company | DECK Deckers Brands |
  DELL Dell Technologies | DEO Diageo | DG Dollar General |
  DGX Quest Diagnostics | DHI D. R. Horton | DHR Danaher | DHT DHT |
  DINO HF Sinclair | DIS Walt Disney Company | DK Delek | DKNG DraftKings |
  DLR Digital Realty | DLTR Dollar Tree | DOC Healthpeak Properties |
  DOCU DocuSign | DOV Dover | DOW Dow | DPZ Domino's | DRI Darden Restaurants |
  DTE DTE Energy | DUK Duke Energy | DUOL Duolingo | DVA DaVita |
  DVN Devon Energy | DXCM Dexcom | E Eni | EBAY eBay | ECHO EchoStar |
  ECL Ecolab | ED Consolidated Edison | EFX Equifax | EG Everest Group |
  EIX Edison International | EL Estée Lauder Companies | ELF e.l.f. |
  ELV Elevance Health | EME Emcor | EMR Emerson Electric | ENB Enbridge |
  ENPH Enphase | ENTG Entegris | EOG EOG Resources | EPD Enterprise Products |
  EQIX Equinix | EQNR Equinor | EQT EQT | ERIC Ericsson | ERIE Erie Indemnity |
  ES Eversource Energy | ESLT Elbit | ESS Essex Property Trust |
  ET Energy Transfer | ETN Eaton | ETR Entergy | ETSY Etsy | EVRG Evergy |
  EW Edwards Lifesciences | EXC Exelon | EXE Expand Energy |
  EXPD Expeditors International | EXPE Expedia Group | EXR Extra Space Storage |
  F Ford Motor Company | FANG Diamondback Energy | FAST Fastenal |
  FCX Freeport-McMoRan | FDS FactSet | FDX FedEx | FDXF FedEx Freight |
  FE FirstEnergy | FERG Ferguson Enterprises | FFIV F5 | FICO Fair Isaac |
  FIS Fidelity National Information Services | FISV Fiserv |
  FITB Fifth Third Bancorp | FIX Comfort Systems USA | FLEX Flex |
  FLUT Flutter | FNV Franco-Nevada | FOX Fox | FOXA Fox | FRO Frontline |
  FRT Federal Realty Investment Trust | FSLR First Solar | FTI TechnipFMC |
  FTNT Fortinet | FTV Fortive | GAP Gap | GD General Dynamics | GDDY GoDaddy |
  GE GE Aerospace | GEHC GE HealthCare | GEN Gen Digital | GEV GE Vernova |
  GFI Gold Fields | GFS GlobalFoundries | GGAL Grupo Galicia | GH Guardant |
  GILD Gilead Sciences | GIS General Mills | GL Globe Life | GLOB Globant |
  GLW Corning | GLXY Galaxy | GM General Motors | GME GameStop | GNRC Generac |
  GOOG Alphabet | GOOGL Alphabet | GPC Genuine Parts Company |
  GPN Global Payments | GRAB Grab | GRMN Garmin | GS Goldman Sachs | GSK GSK |
  GWW W. W. Grainger | H Hyatt | HAL Halliburton | HAS Hasbro |
  HBAN Huntington Bancshares | HBM Hudbay | HCA HCA Healthcare | HD Home Depot |
  HDB HDFC Bank | HIG Hartford | HII Huntington Ingalls Industries |
  HIMS Hims & Hers | HL Hecla | HLT Hilton Worldwide | HMC Honda |
  HMY Harmony Gold | HON Honeywell Technologies | HONA Honeywell Aerospace |
  HOOD Robinhood Markets | HPE Hewlett Packard Enterprise | HPQ HP |
  HRL Hormel Foods | HSBC HSBC | HSIC Henry Schein | HST Host Hotels & Resorts |
  HSY Hershey Company | HUBB Hubbell Incorporated | HUBS HubSpot | HUM Humana |
  HUT Hut 8 | HWM Howmet Aerospace | IBKR Interactive Brokers | IBM IBM |
  IBN ICICI Bank | ICE Intercontinental Exchange | IDXX Idexx Laboratories |
  IEX IDEX | IFF International Flavors & Fragrances | ILMN Illumina |
  INCY Incyte | INFY Infosys | ING ING | INSW International Seaways |
  INTC Intel | INTU Intuit | INVH Invitation Homes | IONQ IonQ |
  IP International Paper | IQV IQVIA | IR Ingersoll Rand | IREN IREN |
  IRM Iron Mountain | ISRG Intuitive Surgical | IT Gartner |
  ITUB Itaú Unibanco | ITW Illinois Tool Works | IVZ Invesco |
  J Jacobs Solutions | JBHT J.B. Hunt | JBL Jabil | JBLU JetBlue |
  JCI Johnson Controls | JD JD.com | JKHY Jack Henry & Associates |
  JNJ Johnson & Johnson | JOBY Joby | JPM JPMorgan Chase |
  KDP Keurig Dr Pepper | KEX Kirby | KEY KeyCorp | KEYS Keysight Technologies |
  KGC Kinross | KHC Kraft Heinz | KIM Kimco Realty | KKR KKR & Co. | KLAC KLA |
  KMB Kimberly-Clark | KMI Kinder Morgan | KO Coca-Cola Company | KR Kroger |
  KSS Kohl's | KTOS Kratos | L Loews | LAC Lithium Americas | LAZ Lazard |
  LCID Lucid | LDOS Leidos | LEN Lennar | LEU Centrus | LH Labcorp |
  LHX L3Harris | LI Li Auto | LII Lennox International | LIN Linde |
  LIND Lindblad | LITE Lumentum | LLY Eli Lilly | LMND Lemonade |
  LMT Lockheed Martin | LNG Cheniere Energy | LNT Alliant Energy | LOW Lowe's |
  LRCX Lam Research | LSCC Lattice | LULU Lululemon Athletica |
  LUNR Intuitive Machines | LUV Southwest Airlines | LVS Las Vegas Sands |
  LYB LyondellBasell | LYFT Lyft | LYG Lloyds | LYV Live Nation Entertainment |
  M Macy's | MA Mastercard | MAA Mid-America Apartment Communities |
  MAR Marriott International | MARA MARA | MAS Masco | MATX Matson |
  MCD McDonald's | MCHP Microchip Technology | MCK McKesson | MCO Moody's |
  MDB MongoDB | MDLZ Mondelez International | MDT Medtronic |
  MELI MercadoLibre | MET MetLife | META Meta Platforms | MGM MGM Resorts |
  MKC McCormick & Company | MKSI MKS | MLM Martin Marietta Materials | MMM 3M |
  MNST Monster Beverage | MO Altria | MOS Mosaic | MP MP Materials |
  MPC Marathon Petroleum | MPLX MPLX | MPWR Monolithic Power Systems |
  MRK Merck & Co. | MRNA Moderna | MRSH Marsh McLennan |
  MRVL Marvell Technology | MS Morgan Stanley | MSCI MSCI | MSFT Microsoft |
  MSI Motorola Solutions | MSTR Strategy | MTB M&T Bank | MTD Mettler Toledo |
  MTDR Matador | MTSI MACOM | MU Micron Technology | MUFG Mitsubishi UFJ |
  NBIS Nebius | NCLH Norwegian Cruise Line Holdings | NDAQ Nasdaq |
  NDSN Nordson | NE Noble | NEE NextEra Energy | NEM Newmont | NET Cloudflare |
  NFLX Netflix | NI NiSource | NIO Nio | NKE Nike | NLY Annaly | NMR Nomura |
  NNE Nano Nuclear | NOC Northrop Grumman | NOK Nokia | NOV NOV |
  NOW ServiceNow | NRG NRG Energy | NSC Norfolk Southern | NTAP NetApp |
  NTES NetEase | NTLA Intellia | NTR Nutrien | NTRS Northern Trust |
  NU Nu Holdings | NUE Nucor | NVAX Novavax | NVDA Nvidia | NVO Novo Nordisk |
  NVR NVR | NVS Novartis | NWS News Corp | NWSA News Corp |
  NXPI NXP Semiconductors | O Realty Income | ODFL Old Dominion | OKE Oneok |
  OKLO Oklo | OKTA Okta | OMC Omnicom Group | ON ON Semiconductor | ONDS Ondas |
  ONON On | ONTO Onto | OPEN Opendoor | ORCL Oracle | ORLY O'Reilly Automotive |
  OSCR Oscar | OTIS Otis Worldwide | OWL Blue Owl | OXY Occidental Petroleum |
  P Everpure | PAAS Pan American Silver | PANW Palo Alto Networks |
  PATH UiPath | PAYX Paychex | PBF PBF | PBR Petrobras | PCAR Paccar |
  PCG PG&E | PDD PDD | PEG Public Service Enterprise Group | PENN Penn |
  PEP PepsiCo | PFE Pfizer | PFG Principal Financial Group |
  PG Procter & Gamble | PGR Progressive | PH Parker Hannifin | PHM PulteGroup |
  PINS Pinterest | PKG Packaging Corporation of America | PL Planet Labs |
  PLD Prologis | PLTR Palantir Technologies | PLUG Plug Power |
  PM Philip Morris International | PNC PNC Financial Services | PNR Pentair |
  PNW Pinnacle West Capital | PODD Insulet | PPG PPG Industries | PPL PPL |
  PR Permian Resources | PRU Prudential Financial | PSA Public Storage |
  PSX Phillips 66 | PTC PTC | PTON Peloton | PWR Quanta Services | PYPL PayPal |
  Q Qnity Electronics | QBTS D-Wave | QCOM Qualcomm | QS QuantumScape |
  QUBT Quantum Computing | RACE Ferrari | RBLX Roblox | RCAT Red Cat |
  RCL Royal Caribbean Group | RDDT Reddit | REG Regency Centers |
  REGN Regeneron Pharmaceuticals | RF Regions Financial | RGTI Rigetti |
  RIG Transocean | RIO Rio Tinto | RIOT Riot | RIVN Rivian |
  RJF Raymond James Financial | RKLB Rocket Lab | RKT Rocket Companies |
  RL Ralph Lauren | RMD ResMed | ROIV Roivant Sciences |
  ROK Rockwell Automation | ROKU Roku | ROL Rollins | ROP Roper Technologies |
  ROST Ross Stores | RRC Range Resources | RSG Republic Services | RTX RTX |
  RUN Sunrun | RVTY Revvity | RXRX Recursion | RY Royal Bank of Canada |
  RYAAY Ryanair | S SentinelOne | SAIC SAIC | SAN Santander | SAP SAP |
  SBAC SBA Communications | SBET SharpLink | SBUX Starbucks |
  SCCO Southern Copper | SCHW Charles Schwab | SE Sea | SEDG SolarEdge |
  SHAK Shake Shack | SHEL Shell | SHOP Shopify | SHW Sherwin-Williams |
  SJM J.M. Smucker Company | SKYD Skydance | SLB Schlumberger | SM SM Energy |
  SMCI Supermicro | SMFG Sumitomo Mitsui | SMR NuScale | SN SharkNinja |
  SNA Snap-on | SNAP Snap | SNDK Sandisk | SNOW Snowflake | SNPS Synopsys |
  SNY Sanofi | SO Southern Company | SOFI SoFi | SOLV Solventum | SONY Sony |
  SOUN SoundHound | SPG Simon Property Group | SPGI S&P Global | SPOT Spotify |
  SQM SQM | SRE Sempra | SRPT Sarepta | STE Steris | STLA Stellantis |
  STLD Steel Dynamics | STM STMicroelectronics | STNG Scorpio Tankers |
  STT State Street | STX Seagate Technology | STZ Constellation Brands |
  SU Suncor | SW Smurfit Westrock | SWK Stanley Black & Decker |
  SWKS Skyworks Solutions | SYF Synchrony Financial | SYK Stryker | SYY Sysco |
  T AT&T | TAK Takeda | TCOM Trip.com | TD Toronto-Dominion |
  TDG TransDigm Group | TDW Tidewater | TDY Teledyne Technologies |
  TEAM Atlassian | TECK Teck | TEL TE Connectivity | TEM Tempus | TER Teradyne |
  TEVA Teva | TFC Truist Financial | TGT Target | TJX TJX Companies |
  TKO TKO Group Holdings | TLN Talen | TM Toyota | TME Tencent Music |
  TMO Thermo Fisher Scientific | TMUS T-Mobile US | TNK Teekay Tankers |
  TOST Toast | TPG TPG | TPL Texas Pacific Land | TPR Tapestry |
  TRGP Targa Resources | TRMB Trimble | TROW T. Rowe Price | TRP TC Energy |
  TRV Travelers Companies | TSCO Tractor Supply | TSLA Tesla | TSM TSMC |
  TSN Tyson Foods | TT Trane Technologies | TTE TotalEnergies |
  TTWO Take-Two Interactive | TWLO Twilio | TXN Texas Instruments |
  TXT Textron | TYL Tyler Technologies | U Unity |
  UAL United Airlines Holdings | UBER Uber | UBS UBS | UDR UDR |
  UEC Uranium Energy | UHS Universal Health Services | UL Unilever |
  ULTA Ulta Beauty | UMC UMC | UNH UnitedHealth Group | UNP Union Pacific |
  UPS United Parcel Service | UPST Upstart | URI United Rentals |
  USAR USA Rare Earth | USB U.S. Bancorp | UUUU Energy Fuels | V Visa |
  VAL Valaris | VALE Vale | VEEV Veeva Systems | VG Venture Global |
  VICI Vici Properties | VIK Viking | VKTX Viking Therapeutics |
  VLO Valero Energy | VLTO Veralto | VMC Vulcan Materials Company |
  VMRK Vivmark Residential | VRSK Verisk Analytics | VRSN Verisign |
  VRT Vertiv | VRTX Vertex Pharmaceuticals | VST Vistra | VTR Ventas |
  VTRS Viatris | VYLR Vylor | VZ Verizon | W Wayfair | WAB Wabtec | WAT Waters |
  WDAY Workday | WDC Western Digital | WEC WEC Energy Group | WELL Welltower |
  WEN Wendy's | WFC Wells Fargo | WH Wyndham | WIT Wipro | WM Waste Management |
  WMB Williams Companies | WMT Walmart | WOLF Wolfspeed | WPC W. P. Carey |
  WPM Wheaton | WRB W. R. Berkley | WSM Williams-Sonoma |
  WST West Pharmaceutical Services | WTW Willis Towers Watson |
  WU Western Union | WULF TeraWulf | WY Weyerhaeuser | WYNN Wynn Resorts |
  XEL Xcel Energy | XOM ExxonMobil | XPEV XPeng | XYL Xylem | XYZ Block |
  YPF YPF | YUM Yum! Brands | Z Zillow | ZBH Zimmer Biomet |
  ZBRA Zebra Technologies | ZIM ZIM | ZM Zoom | ZS Zscaler | ZTS Zoetis
`

const COMPANIES = new Map(
  LIST.split('|').map((entry) => {
    const [ticker, ...name] = entry.trim().split(' ')
    return [ticker, name.join(' ')] as const
  }),
)

/** What people call the company. The terminal's own list has the word. */
export const companyName = (ticker: string): string | null =>
  stockName(ticker) ?? COMPANIES.get(ticker.toUpperCase()) ?? null
