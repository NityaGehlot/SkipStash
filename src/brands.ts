// Well-known brands, by topic id. Ads often name only the brand, so these put them under the right interest.
// A brand starting with = is also an everyday word, and only counts as the advertiser's name or its site.
const list = (text: string) => text.split(',').map(b => b.trim());

export const BRANDS: Record<string, string[]> = Object.fromEntries(Object.entries({
  tech: 'samsung, =apple, iphone, ipad, macbook, microsoft, dell, lenovo, asus, =hp, =pixel, sony, logitech, anker, bose, verizon, t-mobile, =att, xfinity, nordvpn, expressvpn, norton, mcafee, intel, amd, nvidia, qualcomm, garmin, gopro, canon, nikon, dropbox, android, squarespace, github',
  ai: 'shopify sidekick, grok, elevenlabs, deepseek, grammarly, runway ml, =suno, =cursor, =jasper, character.ai, notion ai',
  gaming: 'epic games, fortnite, call of duty, electronic arts, ubisoft, riot games, league of legends, blizzard, razer, twitch, pokemon, pokémon, supercell, clash of clans, clash royale, =ea, =steam, activision, royal match, candy crush, genshin',
  fitness: 'whoop, peloton, fitbit, strava, planet fitness, orangetheory, crossfit, gymshark, myfitnesspal, nordictrack, bowflex, garmin, =hydrow, =tonal, orgain, nike, adidas, under armour, lululemon',
  wellness: 'whoop, =calm, headspace, betterhelp, talkspace, oura, ag1, athletic greens, =ritual, =noom, theragun, therabody, =hims, =hers, massage envy',
  sports: 'ncsa, draftkings, fanduel, dazn, fubo, =fanatics, nike, adidas, puma, under armour, wilson sporting, dick\'s sporting goods, dicks sporting goods, prizepicks, underdog fantasy, sunday ticket, stubhub, nascar, formula 1, wwe, pga',
  food: 'raising cane\'s, arby\'s, five guys, papa john\'s, little caesars, panda express, shake shack, whataburger, wingstop, jersey mike\'s, jimmy john\'s, applebee\'s, olive garden, dairy queen, doordash, uber eats, ubereats, grubhub, instacart, hellofresh, hello fresh, blue apron, factor meals, mcdonald\'s, mcdonalds, starbucks, =subway, chipotle, taco bell, burger king, wendy\'s, wendys, domino\'s, dominos, pizza hut, kfc, popeyes, chick-fil-a, dunkin, coca-cola, coke, pepsi, red bull, doritos, oreo, hershey, =kroger, =sprite, gatorade, panera',
  travel: 'airbnb, expedia, booking.com, =booking, vrbo, marriott, hilton, hyatt, kayak, tripadvisor, priceline, hopper, =delta, =united, =southwest, jetblue, american airlines, royal caribbean, carnival cruise, hotels.com, disneyland, disney world',
  fashion: 'nike, adidas, puma, zara, =gap, old navy, shein, h&m, levi\'s, levis, asos, gucci, prada, louis vuitton, nordstrom, macy\'s, macys, skechers, =vans, converse, crocs, uniqlo, lululemon, gymshark, =fossil, pandora, temu, stitch fix',
  beauty: 'sephora, =ulta, l\'oreal, l\'oréal, loreal, maybelline, neutrogena, cerave, =dove, olay, gillette, =native, estee lauder, estée lauder, fenty, nivea, garnier, =revlon, =clinique, dyson airwrap, manscaped, old spice',
  finance: 'h&r block, intuit, paypal, venmo, robinhood, coinbase, =chase, american express, amex, capital one, wells fargo, bank of america, visa card, mastercard, turbotax, geico, =progressive, state farm, allstate, liberty mutual, sofi, =chime, cash app, fidelity, charles schwab, =affirm, klarna, =discover, credit karma, experian, vanguard, nerdwallet',
  education: 'duolingo, coursera, udemy, khan academy, skillshare, masterclass, babbel, rosetta stone, chegg, quizlet, =brilliant, codecademy, grand canyon university, snhu, =phoenix, sat prep, act prep, outschool, kumon',
  home: 'ikea, wayfair, home depot, lowe\'s, lowes, =casper, dyson, roomba, irobot, sherwin-williams, ashley furniture, =purple, zillow, swiffer, =tide, febreze, bissell, =shark, =ring, simplisafe, =nest, ace hardware, tempur-pedic, crate and barrel',
  cars: 'toyota, honda, =ford, chevrolet, chevy, tesla, bmw, mercedes, mercedes-benz, audi, hyundai, =kia, nissan, subaru, volkswagen, mazda, jeep, lexus, gmc, dodge, porsche, volvo, rivian, cadillac, acura, carvana, carmax, autozone, michelin, goodyear, jiffy lube, =ram',
  entertainment: 'hbo, =max, =peacock, paramount+, paramount plus, spotify, prime video, =audible, warner bros, universal pictures, marvel, dc studios, pixar, star wars, apple music, sirius xm, siriusxm, ticketmaster, crunchyroll, youtube premium, youtube tv, =sling, fandango, amc theatres, broadway',
  health: 'wegovy, ozempic, zepbound, mounjaro, semaglutide, tirzepatide, vaping, vape, tobacco, quit smoking, vaccine, pfizer, moderna, walgreens, cvs, unitedhealthcare, blue cross, kaiser permanente, aetna, cigna, =humana, zocdoc, goodrx, tylenol, advil, claritin, zyrtec, =hims, =hers, medicare, =noom, invisalign, colgate, crest',
  pets: 'chewy.com, =chewy, petco, petsmart, purina, blue buffalo, barkbox, =bark, =rover, pedigree, royal canin, farmer\'s dog, the farmers dog, friskies, whiskas, frontline plus, =greenies, fancy feast',
  business: 'shopify, squarespace, =wix, quickbooks, salesforce, hubspot, mailchimp, godaddy, =gusto, linkedin, =square, =stripe, zoom workplace, slack, =indeed, ziprecruiter, =monday, =asana, =notion, legalzoom, vistaprint, docusign, canva, zendesk, google ads, google workspace, =ramp, =brex, xero, freshbooks',
}).map(([id, text]) => [id, list(text)]));

/** Pieces that say what a site is about even when run together, as in ncsasports.org. */
export const SITE_PARTS: Record<string, RegExp> = {
  gaming: /(games|gaming)$/,
  fitness: /(fitness|gym|workouts?)$/,
  wellness: /(wellness|yoga|meditation)$/,
  sports: /^sports|(?<!tran)sports?$/,
  food: /(foods|pizza|kitchen|coffee|burgers?)$/,
  travel: /^travel|(travel|hotels?|airlines|airways|cruises|vacations)$/,
  fashion: /(fashion|clothing|apparel|shoes)$/,
  beauty: /(beauty|cosmetics|skincare)$/,
  finance: /(bank|insurance|mortgage|financial|creditunion)$/,
  education: /(university|college|academy|school|education)$/,
  home: /(furniture|mattress|homedecor)$/,
  cars: /(motors|automotive|autoparts|usedcars)$/,
  health: /(health|healthcare|medical|pharmacy|dental|clinic)$/,
  pets: /(pets|petfood|veterinary)$/,
};
