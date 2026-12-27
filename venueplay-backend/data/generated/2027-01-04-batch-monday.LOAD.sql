-- =====================================================================
-- Trivia bank load: 2027-01-04-batch-monday.json (100 questions), Jobs row 344
-- ---------------------------------------------------------------------
-- Made by venueplay-backend/tools/trivia-batch-sql.py from the batch file. Do not edit by hand:
-- tools/trivia-batch-sql.test.py checks this file is exactly what the tool prints.
-- WHAT. Appends each question to its theme's LIBRARY set (the add-trivia.py theme map), seq after the set's
-- highest, and raises that set's question_count by what was really added. Words, options, right answer,
-- fine category and difficulty are the fact-checked batch, unchanged.
-- SAFE TWICE. A question already in any library set (same words, spaces and case aside) is skipped.
-- REFUSES, nothing changed, if a theme has two library sets.
-- WHO. Dean pastes the whole file into the LIVE Supabase SQL editor and presses Run. The last result is the
-- read-back: per theme, how many of these questions are now in the library (expect the batch total).
-- NOT RUN: not on TEST, not on LIVE (written 20 Dec 2026).
-- AFTER IT RUNS (one commit, as e151a98d4 did on 26 Oct): git mv the batch json to data/generated/loaded/,
-- append its questions to data/trivia-library.json, and raise venueplay/data/trivia-count.json by the
-- number added. Do NOT also run add-trivia.py on this batch.
-- =====================================================================
drop table if exists pg_temp.vp_trivia_batch;
create temp table vp_trivia_batch (ord int primary key, theme text not null, question text not null,
  options jsonb not null, correct_index int not null, category text, difficulty text);
insert into vp_trivia_batch (ord, theme, question, options, correct_index, category, difficulty) values
(1, $vpq$Sport$vpq$, $vpq$Which English leg-spinner bowled Don Bradman for a duck in his final Test innings in 1948?$vpq$, '["Jim Laker", "Doug Wright", "Eric Hollies", "Alec Bedser"]'::jsonb, 2, $vpq$Sport$vpq$, 'hard'),
(2, $vpq$Sport$vpq$, $vpq$Which Australian batter was the first to score a Test century before lunch on the first day, at Old Trafford in 1902?$vpq$, '["Victor Trumper", "Don Bradman", "Clem Hill", "Charles Macartney"]'::jsonb, 0, $vpq$Sport$vpq$, 'hard'),
(3, $vpq$Sport$vpq$, $vpq$Which Australian batter scored 210 in the tied Test in Madras in 1986 in extreme heat?$vpq$, '["Geoff Marsh", "Dean Jones", "Allan Border", "David Boon"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(4, $vpq$Sport$vpq$, $vpq$Which wicketkeeper smashed 149 in the 2007 Cricket World Cup final?$vpq$, '["Ian Healy", "Adam Gilchrist", "Brad Haddin", "Rod Marsh"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(5, $vpq$Sport$vpq$, $vpq$The Pink Test at the SCG raises money for the foundation of which bowler?$vpq$, '["Jason Gillespie", "Glenn McGrath", "Brett Lee", "Dennis Lillee"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(6, $vpq$Sport$vpq$, $vpq$Which Australian captain, nicknamed the Big Ship, led the 1920-21 team to a 5-0 Ashes whitewash?$vpq$, '["Monty Noble", "Herbie Collins", "Joe Darling", "Warwick Armstrong"]'::jsonb, 3, $vpq$Sport$vpq$, 'hard'),
(7, $vpq$Sport$vpq$, $vpq$Which Australian won Wimbledon singles titles in both 1956 and 1957?$vpq$, '["Ken Rosewall", "Rod Laver", "Lew Hoad", "Neale Fraser"]'::jsonb, 2, $vpq$Sport$vpq$, 'medium'),
(8, $vpq$Sport$vpq$, $vpq$In which year did the Australian Open move from Kooyong to Flinders Park, now Melbourne Park?$vpq$, '["1992", "1988", "1980", "1975"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(9, $vpq$Sport$vpq$, $vpq$In 2008 the Australian Open switched from Rebound Ace to which hard court surface?$vpq$, '["Plexicushion", "Greenset", "DecoTurf", "Laykold"]'::jsonb, 0, $vpq$Sport$vpq$, 'medium'),
(10, $vpq$Sport$vpq$, $vpq$Which Australian won the 1976 Australian Open men's singles while ranked 212th in the world?$vpq$, '["Mark Edmondson", "Tony Roche", "Ken Rosewall", "Phil Dent"]'::jsonb, 0, $vpq$Sport$vpq$, 'hard'),
(11, $vpq$Australiana$vpq$, $vpq$Which NSW town was the base of the Snowy Mountains Hydro-electric Scheme?$vpq$, '["Wagga Wagga", "Jindabyne", "Goulburn", "Cooma"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(12, $vpq$Australiana$vpq$, $vpq$Which Queensland village is reached by the Skyrail Rainforest Cableway from Cairns?$vpq$, '["Kuranda", "Port Douglas", "Atherton", "Mission Beach"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(13, $vpq$Australiana$vpq$, $vpq$Halls Gap is a tourist town in which Victorian national park?$vpq$, '["Great Otway National Park", "Grampians National Park", "Wilsons Promontory National Park", "Alpine National Park"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'easy'),
(14, $vpq$Australiana$vpq$, $vpq$Which Great Barrier Reef island did Captain Cook climb in 1770 to look for a passage through the reef?$vpq$, '["Hamilton Island", "Magnetic Island", "Heron Island", "Lizard Island"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'hard'),
(15, $vpq$Australiana$vpq$, $vpq$Which Western Australian town has the longest timber jetty in the Southern Hemisphere, at 1.8 kilometres?$vpq$, '["Busselton", "Bunbury", "Albany", "Esperance"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(16, $vpq$Australiana$vpq$, $vpq$Which natural feature near Kiama on the NSW South Coast sprays seawater high into the air?$vpq$, '["The Arch", "The Three Sisters", "The Pinnacle", "The Blowhole"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'easy'),
(17, $vpq$Australiana$vpq$, $vpq$Booderee National Park is in which small Australian territory on the NSW south coast?$vpq$, '["Australian Capital Territory", "Norfolk Island", "Northern Territory", "Jervis Bay Territory"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'hard'),
(18, $vpq$Australiana$vpq$, $vpq$Cockle Creek, where Australia's most southerly drivable road ends, is in which state?$vpq$, '["Victoria", "Western Australia", "Tasmania", "South Australia"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'medium'),
(19, $vpq$Australiana$vpq$, $vpq$Healesville Sanctuary, a native wildlife park, is in which part of Victoria, east of Melbourne?$vpq$, '["Mornington Peninsula", "Gippsland Lakes", "Macedon Ranges", "Yarra Ranges"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(20, $vpq$Australiana$vpq$, $vpq$Larry the Lobster is a giant roadside attraction in which state?$vpq$, '["Queensland", "Tasmania", "Victoria", "South Australia"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(21, $vpq$Geography$vpq$, $vpq$Lusaka is the capital of which African country?$vpq$, '["Zimbabwe", "Zambia", "Botswana", "Malawi"]'::jsonb, 1, $vpq$World Geography$vpq$, 'medium'),
(22, $vpq$Geography$vpq$, $vpq$Port Vila is the capital of which Pacific nation?$vpq$, '["Samoa", "Fiji", "Vanuatu", "Solomon Islands"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(23, $vpq$Geography$vpq$, $vpq$Tirana is the capital of which Balkan country?$vpq$, '["Montenegro", "North Macedonia", "Kosovo", "Albania"]'::jsonb, 3, $vpq$World Geography$vpq$, 'medium'),
(24, $vpq$Geography$vpq$, $vpq$Nuku'alofa is the capital of which Pacific kingdom?$vpq$, '["Samoa", "Fiji", "Tonga", "Vanuatu"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(25, $vpq$Geography$vpq$, $vpq$Mount Fitz Roy, a granite peak in Patagonia, lies on the border of Argentina and which country?$vpq$, '["Chile", "Uruguay", "Peru", "Bolivia"]'::jsonb, 0, $vpq$World Geography$vpq$, 'medium'),
(26, $vpq$Geography$vpq$, $vpq$The Ruwenzori range, long linked to the legendary Mountains of the Moon, lies on the border of Uganda and which country?$vpq$, '["Rwanda", "Kenya", "Tanzania", "Democratic Republic of the Congo"]'::jsonb, 3, $vpq$World Geography$vpq$, 'hard'),
(27, $vpq$Geography$vpq$, $vpq$Which Hungarian lake is the largest lake in Central Europe?$vpq$, '["Lake Velence", "Lake Balaton", "Lake Heviz", "Lake Tisza"]'::jsonb, 1, $vpq$World Geography$vpq$, 'hard'),
(28, $vpq$Geography$vpq$, $vpq$The Hindu Kush mountain range stretches mainly across which country?$vpq$, '["Iran", "Afghanistan", "Turkmenistan", "India"]'::jsonb, 1, $vpq$World Geography$vpq$, 'easy'),
(29, $vpq$Geography$vpq$, $vpq$Which is the northernmost national capital in the world?$vpq$, '["Reykjavik", "Helsinki", "Oslo", "Stockholm"]'::jsonb, 0, $vpq$World Geography$vpq$, 'easy'),
(30, $vpq$Geography$vpq$, $vpq$Which river flows through the French city of Bordeaux?$vpq$, '["Loire", "Seine", "Garonne", "Rhone"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(31, $vpq$Food & Drink$vpq$, $vpq$James Boag's beer is brewed in which Tasmanian city?$vpq$, '["Launceston", "Devonport", "Burnie", "Hobart"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(32, $vpq$Food & Drink$vpq$, $vpq$Which herb is the base of Argentina's chimichurri sauce?$vpq$, '["Mint", "Parsley", "Basil", "Coriander"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'medium'),
(33, $vpq$Food & Drink$vpq$, $vpq$Which Australian native leafy green, eaten by Captain Cook's crew to fight scurvy, is also called Botany Bay spinach?$vpq$, '["Native sorrel", "Samphire", "Warrigal greens", "Saltbush"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'medium'),
(34, $vpq$Food & Drink$vpq$, $vpq$Which bitters is traditionally added to a lemon, lime and bitters?$vpq$, '["Aperol", "Campari", "Fernet-Branca", "Angostura"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(35, $vpq$Food & Drink$vpq$, $vpq$Dukkah, a dry blend of nuts, herbs and spices, originated in which country?$vpq$, '["Lebanon", "Egypt", "Morocco", "Turkey"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'medium'),
(36, $vpq$Food & Drink$vpq$, $vpq$Labneh, a thick Middle Eastern spread, is made by straining what?$vpq$, '["Yoghurt", "Cream", "Whey", "Buttermilk"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(37, $vpq$Food & Drink$vpq$, $vpq$Which Sicilian frozen dessert of ice, sugar and flavouring is often eaten with a brioche?$vpq$, '["Semifreddo", "Cassata", "Cannoli", "Granita"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(38, $vpq$Food & Drink$vpq$, $vpq$Which Latin American cake is soaked in three kinds of milk?$vpq$, '["Tres leches", "Flan", "Churros", "Dulce de leche"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'easy'),
(39, $vpq$Food & Drink$vpq$, $vpq$Which fish is traditionally cured with salt, sugar and dill to make gravlax?$vpq$, '["Herring", "Mackerel", "Salmon", "Trout"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'easy'),
(40, $vpq$Food & Drink$vpq$, $vpq$Which citrus juice is traditionally whisked into hollandaise sauce with egg yolks and butter?$vpq$, '["Grapefruit", "Orange", "Lemon", "Lime"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'easy'),
(41, $vpq$General Knowledge$vpq$, $vpq$The European Space Agency launches its Ariane rockets from Kourou in which territory?$vpq$, '["French Guiana", "Brazil", "Guyana", "Suriname"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'medium'),
(42, $vpq$General Knowledge$vpq$, $vpq$Which outback track in Western Australia is claimed to be the longest historic stock route in the world?$vpq$, '["Birdsville Track", "Strzelecki Track", "Canning Stock Route", "Oodnadatta Track"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'hard'),
(43, $vpq$General Knowledge$vpq$, $vpq$On which date is Wattle Day celebrated in Australia?$vpq$, '["25 April", "1 January", "26 January", "1 September"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'medium'),
(44, $vpq$General Knowledge$vpq$, $vpq$In Australia, Father's Day is celebrated in which month?$vpq$, '["June", "September", "November", "March"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'easy'),
(45, $vpq$General Knowledge$vpq$, $vpq$Tropfest, a short film festival, began at a cafe in which Sydney suburb?$vpq$, '["Newtown", "Bondi", "Darlinghurst", "Manly"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'hard'),
(46, $vpq$General Knowledge$vpq$, $vpq$The Sydney Festival, a major arts festival, is held each year in which month?$vpq$, '["April", "January", "September", "November"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'easy'),
(47, $vpq$General Knowledge$vpq$, $vpq$In which year did Perth host the British Empire and Commonwealth Games?$vpq$, '["1950", "1954", "1958", "1962"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'medium'),
(48, $vpq$General Knowledge$vpq$, $vpq$Which former Deputy Prime Minister later became Australia's ambassador to the Holy See?$vpq$, '["John Anderson", "Mark Vaile", "Tim Fischer", "Doug Anthony"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'medium'),
(49, $vpq$General Knowledge$vpq$, $vpq$Which Australian state's flag features a Maltese cross?$vpq$, '["New South Wales", "Tasmania", "Victoria", "Queensland"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'medium'),
(50, $vpq$General Knowledge$vpq$, $vpq$Which Australian businessman began an airline in 1936 with a first service from Hamilton to Melbourne?$vpq$, '["Hudson Fysh", "Rupert Murdoch", "Kerry Packer", "Reg Ansett"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'medium'),
(51, $vpq$History$vpq$, $vpq$Which Irish-born gold digger led the 1854 Eureka Stockade rebellion?$vpq$, '["Henry Parkes", "Edward Hargraves", "Raffaello Carboni", "Peter Lalor"]'::jsonb, 3, $vpq$History$vpq$, 'medium'),
(52, $vpq$History$vpq$, $vpq$Which Light Horse sniper, nicknamed the Murderer, was credited with about 150 kills at Gallipoli?$vpq$, '["Billy Sing", "John Simpson Kirkpatrick", "Harry Murray", "Albert Jacka"]'::jsonb, 0, $vpq$History$vpq$, 'hard'),
(53, $vpq$History$vpq$, $vpq$At which 1942 battle in Papua did Allied troops win the first major, decisive victory over Japanese land forces in the Pacific War?$vpq$, '["Tarakan", "Kokoda", "Milne Bay", "Buna"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(54, $vpq$History$vpq$, $vpq$The Dunera Boys, refugees and internees shipped to Australia in 1940, were taken by train to a camp at which NSW Riverina town?$vpq$, '["Cowra", "Wagga Wagga", "Hay", "Deniliquin"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(55, $vpq$History$vpq$, $vpq$Which 1965 bus tour, led by Charles Perkins, drew attention to racial discrimination in NSW country towns?$vpq$, '["The Bark Petition", "The Freedom Ride", "The Tent Embassy", "The Long March"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(56, $vpq$History$vpq$, $vpq$The failed Bay of Pigs invasion of 1961 aimed to overthrow which Cuban leader?$vpq$, '["Raul Castro", "Che Guevara", "Fulgencio Batista", "Fidel Castro"]'::jsonb, 3, $vpq$History$vpq$, 'easy'),
(57, $vpq$History$vpq$, $vpq$From which country did the United States buy the Louisiana Territory in 1803?$vpq$, '["Spain", "France", "Britain", "Mexico"]'::jsonb, 1, $vpq$History$vpq$, 'easy'),
(58, $vpq$History$vpq$, $vpq$Which London diarist left an eyewitness account of the Great Fire of 1666?$vpq$, '["Daniel Defoe", "Christopher Wren", "Robert Hooke", "Samuel Pepys"]'::jsonb, 3, $vpq$History$vpq$, 'medium'),
(59, $vpq$History$vpq$, $vpq$In which Virginia village did Robert E. Lee surrender to Ulysses S. Grant in 1865?$vpq$, '["Fredericksburg", "Richmond", "Appomattox Court House", "Manassas"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(60, $vpq$History$vpq$, $vpq$Which 1757 battle helped the British East India Company take control of Bengal?$vpq$, '["Plassey", "Seringapatam", "Panipat", "Buxar"]'::jsonb, 0, $vpq$History$vpq$, 'hard'),
(61, $vpq$Music$vpq$, $vpq$Which Melbourne songwriter released the 2015 album Sometimes I Sit and Think, and Sometimes I Just Sit?$vpq$, '["Kate Miller-Heidke", "Courtney Barnett", "Missy Higgins", "Julia Stone"]'::jsonb, 1, $vpq$Music$vpq$, 'medium'),
(62, $vpq$Music$vpq$, $vpq$Which singer fronted The Cruel Sea?$vpq$, '["Nick Cave", "Tex Perkins", "Jimmy Barnes", "Paul Kelly"]'::jsonb, 1, $vpq$Music$vpq$, 'hard'),
(63, $vpq$Music$vpq$, $vpq$Which New Zealand singer-songwriter had the 1997 hit Sway?$vpq$, '["Hayley Westenra", "Lorde", "Bic Runga", "Brooke Fraser"]'::jsonb, 2, $vpq$Music$vpq$, 'medium'),
(64, $vpq$Music$vpq$, $vpq$Which band had a 1985 hit with Walking on Sunshine?$vpq$, '["Katrina and the Waves", "Bananarama", "Wham!", "Hall and Oates"]'::jsonb, 0, $vpq$Music$vpq$, 'easy'),
(65, $vpq$Music$vpq$, $vpq$Which singer released the 2002 song Soak Up the Sun?$vpq$, '["Alanis Morissette", "Shania Twain", "Sheryl Crow", "Pink"]'::jsonb, 2, $vpq$Music$vpq$, 'easy'),
(66, $vpq$Music$vpq$, $vpq$Which singer recorded The Boys of Summer in 1984?$vpq$, '["Don Henley", "Bruce Springsteen", "Phil Collins", "Billy Joel"]'::jsonb, 0, $vpq$Music$vpq$, 'medium'),
(67, $vpq$Music$vpq$, $vpq$Which band is behind the 1963 hit Surfin' USA?$vpq$, '["The Beach Boys", "Jan and Dean", "The Surfaris", "The Ventures"]'::jsonb, 0, $vpq$Music$vpq$, 'easy'),
(68, $vpq$Music$vpq$, $vpq$Which Australian-born singer had the 1981 hit Jessie's Girl?$vpq$, '["Rick Springfield", "Rick Astley", "Dave Mason", "Russell Morris"]'::jsonb, 0, $vpq$Music$vpq$, 'medium'),
(69, $vpq$Music$vpq$, $vpq$The Tomorrowland dance music festival is held each July in which country?$vpq$, '["Spain", "Belgium", "Germany", "Netherlands"]'::jsonb, 1, $vpq$Music$vpq$, 'medium'),
(70, $vpq$Music$vpq$, $vpq$An octet is a group of how many musicians?$vpq$, '["Ten", "Twelve", "Six", "Eight"]'::jsonb, 3, $vpq$Music$vpq$, 'easy'),
(71, $vpq$Film & TV$vpq$, $vpq$Which Australian actress played Alice in Tim Burton's 2010 film Alice in Wonderland?$vpq$, '["Naomi Watts", "Margot Robbie", "Emma Watson", "Mia Wasikowska"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'easy'),
(72, $vpq$Film & TV$vpq$, $vpq$Which Australian actress played Princess Diana in the last seasons of The Crown?$vpq$, '["Nicole Kidman", "Naomi Watts", "Emma Corrin", "Elizabeth Debicki"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'medium'),
(73, $vpq$Film & TV$vpq$, $vpq$Which actress played Fran in the 1992 film Strictly Ballroom?$vpq$, '["Tara Morice", "Toni Collette", "Nicole Kidman", "Rachel Griffiths"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(74, $vpq$Film & TV$vpq$, $vpq$Which 1990s US sitcom starred Tim Allen as the host of Tool Time?$vpq$, '["Home Improvement", "Roseanne", "Full House", "Wings"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'easy'),
(75, $vpq$Film & TV$vpq$, $vpq$Which British anthology series created by Charlie Brooker explores the dark side of technology?$vpq$, '["Doctor Who", "Misfits", "Black Mirror", "Utopia"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'easy'),
(76, $vpq$Film & TV$vpq$, $vpq$Which US teen sitcom was set at Bayside High School?$vpq$, '["Beverly Hills 90210", "Saved by the Bell", "Boy Meets World", "Dawson''s Creek"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'easy'),
(77, $vpq$Film & TV$vpq$, $vpq$Which ABC international documentary series first went to air on 14 March 1992?$vpq$, '["Four Corners", "7.30", "Insiders", "Foreign Correspondent"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'medium'),
(78, $vpq$Film & TV$vpq$, $vpq$Which 2001 Australian drama directed by Ray Lawrence stars Anthony LaPaglia as a detective?$vpq$, '["Japanese Story", "Lantana", "Dead Calm", "Candy"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'medium'),
(79, $vpq$Film & TV$vpq$, $vpq$Which actor starred as lifeguard Mitch Buchannon in the original Baywatch TV series?$vpq$, '["Zac Efron", "Pamela Anderson", "Ted McGinley", "David Hasselhoff"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'easy'),
(80, $vpq$Film & TV$vpq$, $vpq$Which 2009 Australian film tells the story of ballet dancer Li Cunxin?$vpq$, '["Mao''s Last Dancer", "Shine", "Lion", "Strictly Ballroom"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(81, $vpq$Science & Nature$vpq$, $vpq$Which organelle in plant cells carries out photosynthesis?$vpq$, '["Vacuole", "Chloroplast", "Ribosome", "Mitochondrion"]'::jsonb, 1, $vpq$Science$vpq$, 'easy'),
(82, $vpq$Science & Nature$vpq$, $vpq$Which organelle contains enzymes that break down waste in a cell?$vpq$, '["Lysosome", "Chloroplast", "Nucleolus", "Vacuole"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(83, $vpq$Science & Nature$vpq$, $vpq$Protons and neutrons are made up of smaller particles called what?$vpq$, '["Electrons", "Neutrinos", "Quarks", "Photons"]'::jsonb, 2, $vpq$Science$vpq$, 'medium'),
(84, $vpq$Science & Nature$vpq$, $vpq$Which hormone is often called the love hormone?$vpq$, '["Cortisol", "Oxytocin", "Insulin", "Adrenaline"]'::jsonb, 1, $vpq$Science$vpq$, 'easy'),
(85, $vpq$Science & Nature$vpq$, $vpq$Which one-atom-thick form of carbon earned the 2010 Nobel Prize in Physics?$vpq$, '["Graphite", "Fullerene", "Graphene", "Diamond"]'::jsonb, 2, $vpq$Science$vpq$, 'medium'),
(86, $vpq$Science & Nature$vpq$, $vpq$Which doughnut-shaped device is used to confine plasma in nuclear fusion research?$vpq$, '["Cyclotron", "Collider", "Tokamak", "Synchrotron"]'::jsonb, 2, $vpq$Science$vpq$, 'hard'),
(87, $vpq$Science & Nature$vpq$, $vpq$Which Australian Antarctic research station is named after a Governor-General who served from 1965 to 1969?$vpq$, '["Davis Station", "Casey Station", "Macquarie Island Station", "Mawson Station"]'::jsonb, 1, $vpq$Science$vpq$, 'medium'),
(88, $vpq$Science & Nature$vpq$, $vpq$The ASKAP radio telescope array is located in which Australian state?$vpq$, '["Queensland", "Western Australia", "New South Wales", "South Australia"]'::jsonb, 1, $vpq$Science$vpq$, 'medium'),
(89, $vpq$Science & Nature$vpq$, $vpq$Which cell organelle modifies and packages proteins for delivery out of the cell?$vpq$, '["Golgi apparatus", "Lysosome", "Ribosome", "Nucleus"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(90, $vpq$Science & Nature$vpq$, $vpq$A UV Index reading of 11 or more is described as what?$vpq$, '["Extreme", "Severe", "Very high", "High"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(91, $vpq$Science & Nature$vpq$, $vpq$Which primatologist studied chimpanzees at Gombe Stream in Tanzania?$vpq$, '["Rachel Carson", "Biruté Galdikas", "Dian Fossey", "Jane Goodall"]'::jsonb, 3, $vpq$Nature & Animals$vpq$, 'easy'),
(92, $vpq$Science & Nature$vpq$, $vpq$Which giant reef fish, nicknamed the Napoleon, has thick lips and a hump on its forehead?$vpq$, '["Barramundi", "Coral trout", "Humphead wrasse", "Queensland grouper"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(93, $vpq$Science & Nature$vpq$, $vpq$Which tiny Australian bird has a male in bright blue breeding plumage and a tail held upright?$vpq$, '["Scarlet robin", "Willie wagtail", "Superb fairy-wren", "Eastern spinebill"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(94, $vpq$Science & Nature$vpq$, $vpq$Which noisy Australian bird, known as the spur-winged plover, swoops at people near its nest?$vpq$, '["Pied currawong", "Noisy miner", "Masked lapwing", "Australian magpie"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(95, $vpq$Science & Nature$vpq$, $vpq$Which Australian bat is the only one that hunts large vertebrates such as birds, reptiles and other mammals?$vpq$, '["Common bentwing bat", "Ghost bat", "Little red flying fox", "Grey-headed flying fox"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'hard'),
(96, $vpq$Science & Nature$vpq$, $vpq$Lumholtz's is a species of which rainforest marsupial of far north Queensland?$vpq$, '["Pademelons", "Quokkas", "Tree-kangaroos", "Wallaroos"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(97, $vpq$Science & Nature$vpq$, $vpq$Which Australian lizard, nicknamed the sleepy lizard, has a stumpy tail that looks like its head?$vpq$, '["Shingleback", "Perentie", "Frilled-neck lizard", "Thorny devil"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'medium'),
(98, $vpq$Science & Nature$vpq$, $vpq$Which whales gather at the Head of Bight in South Australia to calve each winter?$vpq$, '["Humpback whales", "Sperm whales", "Blue whales", "Southern right whales"]'::jsonb, 3, $vpq$Nature & Animals$vpq$, 'medium'),
(99, $vpq$Science & Nature$vpq$, $vpq$Which small Australian parrot has a crest and orange cheek patches?$vpq$, '["Rainbow lorikeet", "Cockatiel", "Galah", "Budgerigar"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'easy'),
(100, $vpq$Science & Nature$vpq$, $vpq$Which mammal of Africa and Asia is covered in overlapping keratin scales and curls into a ball when threatened?$vpq$, '["Pangolin", "Hedgehog", "Porcupine", "Tenrec"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'easy');

begin;

do $chk$
declare t text;
begin
  select b.theme into t from (select distinct theme from vp_trivia_batch) b
   where (select count(*) from vp_question_sets s
           where s.visibility = 'library' and s.owner_venue_id is null and s.title = b.theme) > 1 limit 1;
  if t is not null then
    raise exception 'REFUSED: the theme % has two library sets. Nothing was changed.', t;
  end if;
end
$chk$;

-- A theme with no library set yet: make it the way add-trivia.py does.
insert into vp_question_sets (title, visibility, owner_venue_id, status, question_count)
select b.theme, 'library', null, 'active', 0 from (select distinct theme from vp_trivia_batch) b
 where not exists (select 1 from vp_question_sets s
                    where s.visibility = 'library' and s.owner_venue_id is null and s.title = b.theme);

-- Hold the theme sets while seq is worked out, so a second load cannot take the same numbers.
select s.id from vp_question_sets s
 where s.visibility = 'library' and s.owner_venue_id is null
   and s.title in (select distinct theme from vp_trivia_batch) for update;

with fresh as (
  select b.*, s.id as set_id from vp_trivia_batch b
  join vp_question_sets s
    on s.visibility = 'library' and s.owner_venue_id is null and s.title = b.theme
  where not exists (
    select 1 from vp_questions q join vp_question_sets ls on ls.id = q.set_id
     where ls.visibility = 'library' and ls.owner_venue_id is null
       and lower(regexp_replace(btrim(q.question), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(b.question), '\s+', ' ', 'g')))
), numbered as (
  select f.*, coalesce((select max(q.seq) from vp_questions q where q.set_id = f.set_id), 0)
         + row_number() over (partition by f.set_id order by f.ord) as seq
  from fresh f
), ins as (
  insert into vp_questions (set_id, seq, question, options, correct_index, category, difficulty)
  select set_id, seq, question, options, correct_index, category, difficulty from numbered order by ord
  returning set_id
), n as (select set_id, count(*) as added from ins group by set_id)
update vp_question_sets s set question_count = coalesce(s.question_count, 0) + n.added
  from n where s.id = n.set_id;

commit;

-- Read-back (expect 100 in total).
select b.theme, count(distinct b.ord) as in_library, (select count(*) from vp_trivia_batch x where x.theme = b.theme) as in_batch
  from vp_trivia_batch b
  join vp_questions q on lower(regexp_replace(btrim(q.question), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(b.question), '\s+', ' ', 'g'))
  join vp_question_sets s on s.id = q.set_id and s.visibility = 'library' and s.owner_venue_id is null
 group by b.theme
 order by 1;
