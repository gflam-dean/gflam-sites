-- =====================================================================
-- Trivia bank load: 2026-11-16-batch-monday.json (100 questions), Jobs row 344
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
(1, $vpq$Science & Nature$vpq$, $vpq$How many hearts does an octopus have?$vpq$, '["Three", "Two", "Four", "One"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'easy'),
(2, $vpq$General Knowledge$vpq$, $vpq$The word 'sauna' came into English from which language?$vpq$, '["Norwegian", "Finnish", "Swedish", "Danish"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'easy'),
(3, $vpq$Science & Nature$vpq$, $vpq$Which unit is used to measure frequency?$vpq$, '["Joule", "Newton", "Hertz", "Watt"]'::jsonb, 2, $vpq$Science$vpq$, 'easy'),
(4, $vpq$Science & Nature$vpq$, $vpq$What is a female fox called?$vpq$, '["A jill", "A sow", "A doe", "A vixen"]'::jsonb, 3, $vpq$Nature & Animals$vpq$, 'easy'),
(5, $vpq$General Knowledge$vpq$, $vpq$What colour are aircraft 'black box' flight recorders actually painted?$vpq$, '["Bright orange", "Silver", "Bright yellow", "Matte black"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'medium'),
(6, $vpq$Science & Nature$vpq$, $vpq$What is a group of flamingos often called?$vpq$, '["A murder", "A flamboyance", "A parliament", "A pride"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'medium'),
(7, $vpq$General Knowledge$vpq$, $vpq$Timpani are also commonly known as what?$vpq$, '["Tom-toms", "Snare drums", "Kettledrums", "Bongos"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'medium'),
(8, $vpq$Science & Nature$vpq$, $vpq$Which DuPont chemist invented Kevlar?$vpq$, '["Dorothy Hodgkin", "Katharine Blodgett", "Rosalind Franklin", "Stephanie Kwolek"]'::jsonb, 3, $vpq$Science$vpq$, 'hard'),
(9, $vpq$General Knowledge$vpq$, $vpq$How many strings does a full-size concert pedal harp usually have?$vpq$, '["47", "52", "40", "36"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'hard'),
(10, $vpq$Geography$vpq$, $vpq$Which New Zealand city is nicknamed the Garden City?$vpq$, '["Hamilton", "Christchurch", "Nelson", "Dunedin"]'::jsonb, 1, $vpq$World Geography$vpq$, 'easy'),
(11, $vpq$Geography$vpq$, $vpq$Which New Zealand city is home to the Sky Tower?$vpq$, '["Hamilton", "Wellington", "Auckland", "Christchurch"]'::jsonb, 2, $vpq$World Geography$vpq$, 'easy'),
(12, $vpq$Geography$vpq$, $vpq$Lake Taupō, New Zealand's largest lake, is on which island?$vpq$, '["Stewart Island", "Great Barrier Island", "South Island", "North Island"]'::jsonb, 3, $vpq$World Geography$vpq$, 'easy'),
(13, $vpq$Australiana$vpq$, $vpq$Hosier Lane, famous for its street art, is in which Australian city?$vpq$, '["Melbourne", "Brisbane", "Sydney", "Adelaide"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'easy'),
(14, $vpq$Food & Drink$vpq$, $vpq$Before 1959, kiwifruit was sold in New Zealand under what name?$vpq$, '["Green fig", "Chinese gooseberry", "Monkey pear", "Jade plum"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'medium'),
(15, $vpq$Geography$vpq$, $vpq$The Hobbiton movie set is near which North Island town?$vpq$, '["Whanganui", "Rotorua", "Matamata", "Taupō"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(16, $vpq$Geography$vpq$, $vpq$Baldwin Street, famous as one of the world's steepest streets, is in which New Zealand city?$vpq$, '["Wellington", "Nelson", "Napier", "Dunedin"]'::jsonb, 3, $vpq$World Geography$vpq$, 'medium'),
(17, $vpq$Geography$vpq$, $vpq$The Remarkables mountain range forms the skyline of which New Zealand resort town?$vpq$, '["Queenstown", "Wānaka", "Hanmer Springs", "Te Anau"]'::jsonb, 0, $vpq$World Geography$vpq$, 'medium'),
(18, $vpq$Geography$vpq$, $vpq$Rakiura is the Māori name for which New Zealand island?$vpq$, '["Kapiti Island", "Stewart Island", "Waiheke Island", "Great Barrier Island"]'::jsonb, 1, $vpq$World Geography$vpq$, 'hard'),
(19, $vpq$Geography$vpq$, $vpq$Which is New Zealand's southernmost city?$vpq$, '["Dunedin", "Timaru", "Invercargill", "Gore"]'::jsonb, 2, $vpq$World Geography$vpq$, 'hard'),
(20, $vpq$Sport$vpq$, $vpq$The Silver Ferns are New Zealand's national team in which sport?$vpq$, '["Basketball", "Softball", "Hockey", "Netball"]'::jsonb, 3, $vpq$Sport$vpq$, 'easy'),
(21, $vpq$Sport$vpq$, $vpq$Eden Park, scene of the 1987 and 2011 Rugby World Cup finals, is in which city?$vpq$, '["Auckland", "Dunedin", "Christchurch", "Wellington"]'::jsonb, 0, $vpq$Sport$vpq$, 'easy'),
(22, $vpq$Sport$vpq$, $vpq$In which sport would you 'hang ten'?$vpq$, '["Rock climbing", "Surfing", "Gymnastics", "Water skiing"]'::jsonb, 1, $vpq$Sport$vpq$, 'easy'),
(23, $vpq$Sport$vpq$, $vpq$In netball, what does the position WD stand for?$vpq$, '["Wide Defender", "Wall Defence", "Wing Defence", "Wing Deep"]'::jsonb, 2, $vpq$Sport$vpq$, 'medium'),
(24, $vpq$Sport$vpq$, $vpq$In cricket, a googly is bowled by which kind of bowler?$vpq$, '["An off-spinner", "A fast bowler", "A medium pacer", "A leg-spinner"]'::jsonb, 3, $vpq$Sport$vpq$, 'medium'),
(25, $vpq$Sport$vpq$, $vpq$A 'telemark' landing is judged in which Winter Olympic sport?$vpq$, '["Ski jumping", "Snowboard cross", "Biathlon", "Figure skating"]'::jsonb, 0, $vpq$Sport$vpq$, 'medium'),
(26, $vpq$Sport$vpq$, $vpq$'We're from Tigerland' is the club song of which AFL club?$vpq$, '["Collingwood", "Richmond", "Hawthorn", "Geelong"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(27, $vpq$Sport$vpq$, $vpq$Rugby union's Calcutta Cup is contested by England and which nation?$vpq$, '["Wales", "France", "Scotland", "Ireland"]'::jsonb, 2, $vpq$Sport$vpq$, 'medium'),
(28, $vpq$Sport$vpq$, $vpq$Which Australia v New Zealand cricket trophy is named after two famous cricketing families?$vpq$, '["Border-Gavaskar Trophy", "Trans-Tasman Trophy", "Frank Worrell Trophy", "Chappell-Hadlee Trophy"]'::jsonb, 3, $vpq$Sport$vpq$, 'hard'),
(29, $vpq$Sport$vpq$, $vpq$In darts, what is the highest possible checkout in one visit of three darts?$vpq$, '["170", "160", "180", "167"]'::jsonb, 0, $vpq$Sport$vpq$, 'hard'),
(30, $vpq$Music$vpq$, $vpq$Which band released 'Good Vibrations' in 1966?$vpq$, '["The Turtles", "The Beach Boys", "The Monkees", "The Byrds"]'::jsonb, 1, $vpq$Music$vpq$, 'easy'),
(31, $vpq$Music$vpq$, $vpq$Who released 'Dancing in the Dark' in 1984?$vpq$, '["Bryan Adams", "Billy Joel", "Bruce Springsteen", "Tom Petty"]'::jsonb, 2, $vpq$Music$vpq$, 'easy'),
(32, $vpq$Music$vpq$, $vpq$Which band had a 2006 hit with 'Chasing Cars'?$vpq$, '["The Fray", "Coldplay", "Keane", "Snow Patrol"]'::jsonb, 3, $vpq$Music$vpq$, 'easy'),
(33, $vpq$Music$vpq$, $vpq$Kate Bush's 1978 debut single shares its title with which classic novel?$vpq$, '["Wuthering Heights", "Rebecca", "Great Expectations", "Jane Eyre"]'::jsonb, 0, $vpq$Music$vpq$, 'easy'),
(34, $vpq$Music$vpq$, $vpq$New Zealand singer Lorde's real first name is what?$vpq$, '["Emma", "Ella", "Eliza", "Ellie"]'::jsonb, 1, $vpq$Music$vpq$, 'medium'),
(35, $vpq$Music$vpq$, $vpq$Which singer teamed up with Herbs on the 1986 hit 'Slice of Heaven'?$vpq$, '["Tim Finn", "Neil Finn", "Dave Dobbyn", "Jon Stevens"]'::jsonb, 2, $vpq$Music$vpq$, 'medium'),
(36, $vpq$Music$vpq$, $vpq$'Six Months in a Leaky Boat' (1982) was a hit for which band?$vpq$, '["Mental As Anything", "Crowded House", "Dragon", "Split Enz"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(37, $vpq$Music$vpq$, $vpq$'Linger' (1993) was an early hit for which Irish band?$vpq$, '["The Cranberries", "Thin Lizzy", "The Corrs", "The Pogues"]'::jsonb, 0, $vpq$Music$vpq$, 'medium'),
(38, $vpq$Music$vpq$, $vpq$Which group took 'Poi E' to number one in New Zealand in 1984?$vpq$, '["Ardijah", "Pātea Māori Club", "Herbs", "Moana and the Moahunters"]'::jsonb, 1, $vpq$Music$vpq$, 'hard'),
(39, $vpq$Music$vpq$, $vpq$Which band reached number one in Australia and New Zealand in 1981 with 'Counting the Beat'?$vpq$, '["DD Smash", "Th'' Dudes", "The Swingers", "Mi-Sex"]'::jsonb, 2, $vpq$Music$vpq$, 'hard'),
(40, $vpq$Film & TV$vpq$, $vpq$Shortland Street is a long-running soap from which country?$vpq$, '["Scotland", "Australia", "Ireland", "New Zealand"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'easy'),
(41, $vpq$Film & TV$vpq$, $vpq$In which fictional Connecticut town is Gilmore Girls set?$vpq$, '["Stars Hollow", "Mystic Falls", "Twin Peaks", "Pawnee"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'easy'),
(42, $vpq$Film & TV$vpq$, $vpq$What is the surname of the family at the centre of Schitt's Creek?$vpq$, '["Dunphy", "Rose", "Roy", "Bluth"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'easy'),
(43, $vpq$Film & TV$vpq$, $vpq$Who directed the 2016 New Zealand film Hunt for the Wilderpeople?$vpq$, '["Niki Caro", "Jane Campion", "Taika Waititi", "Peter Jackson"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'easy'),
(44, $vpq$Film & TV$vpq$, $vpq$Buffy the Vampire Slayer is set in which fictional Californian town?$vpq$, '["Hawkins", "Riverdale", "Woodsboro", "Sunnydale"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'medium'),
(45, $vpq$Film & TV$vpq$, $vpq$Keisha Castle-Hughes earned a Best Actress Oscar nomination for which 2002 New Zealand film?$vpq$, '["Whale Rider", "The World''s Fastest Indian", "Goodbye Pork Pie", "Boy"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(46, $vpq$Film & TV$vpq$, $vpq$In Murray Ball's Footrot Flats, what is the name of Wal's sheepdog?$vpq$, '["Blue", "Dog", "Spot", "Rex"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'medium'),
(47, $vpq$Film & TV$vpq$, $vpq$Which actress played Sue Charlton opposite Paul Hogan in Crocodile Dundee (1986)?$vpq$, '["Wendy Hughes", "Sigrid Thornton", "Linda Kozlowski", "Rachel Ward"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'medium'),
(48, $vpq$Film & TV$vpq$, $vpq$Which actor earned an Oscar nomination for playing Farmer Hoggett in Babe (1995)?$vpq$, '["Sam Neill", "Bryan Brown", "Jack Thompson", "James Cromwell"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'hard'),
(49, $vpq$Film & TV$vpq$, $vpq$Which film won the very first Academy Award for Best Picture, then called Outstanding Picture?$vpq$, '["Wings", "The Jazz Singer", "Metropolis", "Cimarron"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'hard'),
(50, $vpq$Australiana$vpq$, $vpq$Lygon Street, famous for its Italian restaurants, is in which Australian city?$vpq$, '["Sydney", "Melbourne", "Brisbane", "Adelaide"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'easy'),
(51, $vpq$Geography$vpq$, $vpq$The Algarve is a holiday region in which country?$vpq$, '["Italy", "Greece", "Portugal", "Spain"]'::jsonb, 2, $vpq$World Geography$vpq$, 'easy'),
(52, $vpq$Australiana$vpq$, $vpq$Salamanca Market, held on Saturdays at Salamanca Place, is in which Australian city?$vpq$, '["Launceston", "Perth", "Adelaide", "Hobart"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'easy'),
(53, $vpq$Food & Drink$vpq$, $vpq$Pineapple Lumps, the chocolate-coated lollies, were first made in which country?$vpq$, '["New Zealand", "Canada", "England", "Australia"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'easy'),
(54, $vpq$Food & Drink$vpq$, $vpq$Pimm's No. 1 is a liqueur based on which spirit?$vpq$, '["Brandy", "Gin", "Rum", "Vodka"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'medium'),
(55, $vpq$Food & Drink$vpq$, $vpq$Bircher muesli was created by a doctor from which country?$vpq$, '["Austria", "Germany", "Switzerland", "Sweden"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'medium'),
(56, $vpq$Food & Drink$vpq$, $vpq$Speight's beer has been brewed since 1876 in which New Zealand city?$vpq$, '["Nelson", "Invercargill", "Christchurch", "Dunedin"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(57, $vpq$Food & Drink$vpq$, $vpq$The New Zealand soft drink L&P is named partly after which town?$vpq$, '["Paeroa", "Thames", "Rotorua", "Tauranga"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(58, $vpq$Geography$vpq$, $vpq$The Atomium, built for the 1958 World's Fair, stands in which city?$vpq$, '["Antwerp", "Brussels", "Amsterdam", "Luxembourg"]'::jsonb, 1, $vpq$World Geography$vpq$, 'hard'),
(59, $vpq$Food & Drink$vpq$, $vpq$The Bellini cocktail was created at Harry's Bar in which Italian city?$vpq$, '["Florence", "Rome", "Venice", "Milan"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'hard'),
(60, $vpq$Science & Nature$vpq$, $vpq$The kea, known for pulling rubber off parked cars, is a parrot native to which country?$vpq$, '["Papua New Guinea", "Australia", "Fiji", "New Zealand"]'::jsonb, 3, $vpq$Nature & Animals$vpq$, 'medium'),
(61, $vpq$Science & Nature$vpq$, $vpq$Which New Zealand bird is the world's only flightless parrot?$vpq$, '["Kākāpō", "Takahē", "Kea", "Kākā"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'medium'),
(62, $vpq$Science & Nature$vpq$, $vpq$The tuatara, found only in New Zealand, is what kind of animal?$vpq$, '["An amphibian", "A reptile", "A marsupial", "A bird"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'hard'),
(63, $vpq$Science & Nature$vpq$, $vpq$Horseshoe crab blood turns what colour when it meets oxygen?$vpq$, '["Red", "Green", "Blue", "Black"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'hard'),
(64, $vpq$General Knowledge$vpq$, $vpq$On a standard dartboard, which number sits at the very top?$vpq$, '["5", "12", "1", "20"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'easy'),
(65, $vpq$General Knowledge$vpq$, $vpq$Which Roman numeral stands for 500?$vpq$, '["D", "L", "M", "C"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'medium'),
(66, $vpq$Science & Nature$vpq$, $vpq$Which New Zealand-born physicist is often called the father of nuclear physics?$vpq$, '["J. J. Thomson", "Ernest Rutherford", "James Chadwick", "Niels Bohr"]'::jsonb, 1, $vpq$Science$vpq$, 'hard'),
(67, $vpq$Australiana$vpq$, $vpq$Lake Eyre in South Australia also carries which Aboriginal name?$vpq$, '["Budj Bim", "Gariwerd", "Kati Thanda", "Kata Tjuta"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'hard'),
(68, $vpq$Food & Drink$vpq$, $vpq$Hokey pokey ice cream is plain vanilla with small lumps of what?$vpq$, '["Caramel fudge", "Chocolate chips", "Peanut brittle", "Honeycomb toffee"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(69, $vpq$Food & Drink$vpq$, $vpq$Which spread did food chemist Cyril Callister develop in Melbourne in the early 1920s?$vpq$, '["Vegemite", "Kraft peanut butter", "Promite", "Marmite"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(70, $vpq$History$vpq$, $vpq$In which year was the Treaty of Waitangi first signed?$vpq$, '["1788", "1840", "1852", "1907"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(71, $vpq$Science & Nature$vpq$, $vpq$What is a baby echidna called?$vpq$, '["A kit", "A joey", "A puggle", "A pup"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(72, $vpq$Science & Nature$vpq$, $vpq$The weta, one of the heaviest insects in the world, is native to which country?$vpq$, '["Australia", "Madagascar", "Chile", "New Zealand"]'::jsonb, 3, $vpq$Nature & Animals$vpq$, 'easy'),
(73, $vpq$Science & Nature$vpq$, $vpq$Which New Zealand bird has its nostrils at the very tip of its long beak?$vpq$, '["The kiwi", "The kea", "The pūkeko", "The tūī"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'hard'),
(74, $vpq$General Knowledge$vpq$, $vpq$Which board game includes rooms called the Ballroom, the Conservatory and the Library?$vpq$, '["Trivial Pursuit", "Cluedo", "Monopoly", "Scrabble"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'medium'),
(75, $vpq$General Knowledge$vpq$, $vpq$A diamond wedding anniversary marks how many years of marriage?$vpq$, '["50", "70", "60", "40"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'medium'),
(76, $vpq$Science & Nature$vpq$, $vpq$Which element makes up most of the Sun?$vpq$, '["Carbon", "Helium", "Oxygen", "Hydrogen"]'::jsonb, 3, $vpq$Science$vpq$, 'easy'),
(77, $vpq$Science & Nature$vpq$, $vpq$What does a seismograph record?$vpq$, '["Ground movement from earthquakes", "Wind speed", "Air pressure", "Rainfall"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(78, $vpq$Science & Nature$vpq$, $vpq$In which unit is the loudness of sound usually measured?$vpq$, '["Lumens", "Decibels", "Pascals", "Hertz"]'::jsonb, 1, $vpq$Science$vpq$, 'easy'),
(79, $vpq$Australiana$vpq$, $vpq$Mount Wellington (kunanyi) rises behind which capital city?$vpq$, '["Canberra", "Melbourne", "Hobart", "Adelaide"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'medium'),
(80, $vpq$Food & Drink$vpq$, $vpq$Kūmara is the New Zealand name for which vegetable?$vpq$, '["Parsnip", "Turnip", "Pumpkin", "Sweet potato"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'easy'),
(81, $vpq$Food & Drink$vpq$, $vpq$Saganaki, a dish of pan-fried cheese, comes from which country's cuisine?$vpq$, '["Greece", "Italy", "Lebanon", "Turkey"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(82, $vpq$History$vpq$, $vpq$The Greenpeace ship Rainbow Warrior was sunk in 1985 in which New Zealand city's harbour?$vpq$, '["Wellington", "Auckland", "Napier", "Lyttelton"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(83, $vpq$History$vpq$, $vpq$Who was the first woman to become Prime Minister of New Zealand, in 1997?$vpq$, '["Jacinda Ardern", "Helen Clark", "Jenny Shipley", "Ruth Richardson"]'::jsonb, 2, $vpq$History$vpq$, 'hard'),
(84, $vpq$History$vpq$, $vpq$Which New Zealand Prime Minister led the country's nuclear-free stance in the 1980s?$vpq$, '["Jim Bolger", "Norman Kirk", "Robert Muldoon", "David Lange"]'::jsonb, 3, $vpq$History$vpq$, 'medium'),
(85, $vpq$History$vpq$, $vpq$In which year was Mary MacKillop declared Australia's first saint?$vpq$, '["2010", "1995", "2015", "2001"]'::jsonb, 0, $vpq$History$vpq$, 'medium'),
(86, $vpq$History$vpq$, $vpq$The 1981 Springbok rugby tour sparked mass protests in which country?$vpq$, '["England", "New Zealand", "Australia", "Wales"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(87, $vpq$History$vpq$, $vpq$Suffrage leader Kate Sheppard appears on which New Zealand banknote?$vpq$, '["$20", "$50", "$10", "$5"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(88, $vpq$History$vpq$, $vpq$Which Australian Prime Minister was born in Barry, Wales?$vpq$, '["Kevin Rudd", "Tony Abbott", "Malcolm Turnbull", "Julia Gillard"]'::jsonb, 3, $vpq$History$vpq$, 'hard'),
(89, $vpq$History$vpq$, $vpq$Known as 'King Dick', who led New Zealand's government from 1893 until his death in 1906?$vpq$, '["Richard Seddon", "William Massey", "John Ballance", "Julius Vogel"]'::jsonb, 0, $vpq$History$vpq$, 'hard'),
(90, $vpq$Science & Nature$vpq$, $vpq$What word describes animals that are most active at dawn and dusk?$vpq$, '["Nocturnal", "Crepuscular", "Diurnal", "Matutinal"]'::jsonb, 1, $vpq$Science$vpq$, 'hard'),
(91, $vpq$Science & Nature$vpq$, $vpq$Australia, Antarctica, Africa and South America were once joined in which ancient supercontinent?$vpq$, '["Laurasia", "Atlantis", "Gondwana", "Rodinia"]'::jsonb, 2, $vpq$Science$vpq$, 'medium'),
(92, $vpq$Australiana$vpq$, $vpq$Tasmania's Overland Track runs from Cradle Mountain to which lake?$vpq$, '["Great Lake", "Lake Gordon", "Lake Pedder", "Lake St Clair"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(93, $vpq$Australiana$vpq$, $vpq$Lord Howe Island is part of which Australian state?$vpq$, '["New South Wales", "Victoria", "Queensland", "Tasmania"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(94, $vpq$General Knowledge$vpq$, $vpq$In Morse code, which letter is sent as a single dot?$vpq$, '["A", "E", "I", "T"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'medium'),
(95, $vpq$Australiana$vpq$, $vpq$The Victorian city of Geelong sits on which bay?$vpq$, '["Port Phillip Heads", "Portland Bay", "Corio Bay", "Western Port"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'medium'),
(96, $vpq$Australiana$vpq$, $vpq$Mount Gambier, famous for its Blue Lake, is in which state?$vpq$, '["Victoria", "Tasmania", "Western Australia", "South Australia"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(97, $vpq$Australiana$vpq$, $vpq$Cataract Gorge is a natural landmark in which Tasmanian city?$vpq$, '["Launceston", "Burnie", "Devonport", "Hobart"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'easy'),
(98, $vpq$General Knowledge$vpq$, $vpq$In which card game do players move pegs along a board to keep score?$vpq$, '["Rummy", "Cribbage", "Euchre", "Canasta"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'medium'),
(99, $vpq$Science & Nature$vpq$, $vpq$Which Australian-born scientist shared the 1915 Nobel Prize in Physics with his father, for X-ray crystallography?$vpq$, '["Macfarlane Burnet", "Mark Oliphant", "Lawrence Bragg", "John Eccles"]'::jsonb, 2, $vpq$Science$vpq$, 'hard'),
(100, $vpq$Science & Nature$vpq$, $vpq$What does the 'c' stand for in Einstein's equation E = mc²?$vpq$, '["Calories", "Charge", "Constant mass", "The speed of light"]'::jsonb, 3, $vpq$Science$vpq$, 'medium');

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
