-- =====================================================================
-- Trivia bank load: 2026-12-21-batch-monday.json (100 questions), Jobs row 344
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
(1, $vpq$Food & Drink$vpq$, $vpq$Which bitter red Italian liqueur is the third ingredient in a classic Negroni, with gin and sweet vermouth?$vpq$, '["Campari", "Cointreau", "Amaretto", "Aperol"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(2, $vpq$Sport$vpq$, $vpq$New Zealand yachtsman Sir Peter Blake is best known for which sport?$vpq$, '["Rowing", "Sailing", "Cricket", "Rugby"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(3, $vpq$Film & TV$vpq$, $vpq$Which TV show is set at the paper company Dunder Mifflin?$vpq$, '["Parks and Recreation", "30 Rock", "The Office (US)", "Brooklyn Nine-Nine"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'easy'),
(4, $vpq$Sport$vpq$, $vpq$Geelong Cats fans give their home ground, Kardinia Park, which nickname?$vpq$, '["The Cage", "The Kennel", "The Den", "The Cattery"]'::jsonb, 3, $vpq$Sport$vpq$, 'hard'),
(5, $vpq$Music$vpq$, $vpq$Which Queensland town is home to the Waltzing Matilda Centre?$vpq$, '["Winton", "Cloncurry", "Longreach", "Charleville"]'::jsonb, 0, $vpq$Music$vpq$, 'medium'),
(6, $vpq$Science & Nature$vpq$, $vpq$How many toes does an emu have on each foot?$vpq$, '["Five", "Three", "Four", "Two"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'hard'),
(7, $vpq$Geography$vpq$, $vpq$Which is the most populous province of Canada?$vpq$, '["Alberta", "British Columbia", "Ontario", "Quebec"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(8, $vpq$Sport$vpq$, $vpq$Which team won the inaugural NRL premiership in 1998?$vpq$, '["Canterbury Bulldogs", "Newcastle Knights", "Melbourne Storm", "Brisbane Broncos"]'::jsonb, 3, $vpq$Sport$vpq$, 'medium'),
(9, $vpq$Science & Nature$vpq$, $vpq$What is the pH of pure water at room temperature?$vpq$, '["7", "1", "14", "10"]'::jsonb, 0, $vpq$Science$vpq$, 'easy'),
(10, $vpq$Sport$vpq$, $vpq$In which year did Australia II win the America's Cup?$vpq$, '["1977", "1983", "1995", "1987"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(11, $vpq$History$vpq$, $vpq$In which year did the Gallipoli landings take place?$vpq$, '["1914", "1917", "1915", "1918"]'::jsonb, 2, $vpq$History$vpq$, 'easy'),
(12, $vpq$Food & Drink$vpq$, $vpq$Which nut is traditionally used in basil pesto?$vpq$, '["Almonds", "Walnuts", "Cashews", "Pine nuts"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'easy'),
(13, $vpq$Film & TV$vpq$, $vpq$Which Australian director made Picnic at Hanging Rock?$vpq$, '["Peter Weir", "George Miller", "Gillian Armstrong", "Bruce Beresford"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(14, $vpq$Film & TV$vpq$, $vpq$In which year did the soap opera Neighbours first air in Australia?$vpq$, '["1978", "1985", "1990", "1982"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'medium'),
(15, $vpq$Australiana$vpq$, $vpq$After Hobart, which is Tasmania's second largest city?$vpq$, '["Burnie", "Ulverstone", "Launceston", "Devonport"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'easy'),
(16, $vpq$Australiana$vpq$, $vpq$Which Australian town is the home of the Big Merino, a giant sheep statue?$vpq$, '["Wagga Wagga", "Dubbo", "Bathurst", "Goulburn"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(17, $vpq$Film & TV$vpq$, $vpq$What is the name of Homer Simpson's local bar?$vpq$, '["Moe''s Tavern", "The Lucky Duck", "Cheers", "The Drunken Clam"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'easy'),
(18, $vpq$Geography$vpq$, $vpq$Which New Zealand city sits on the shores of Lake Wakatipu?$vpq$, '["Taupo", "Queenstown", "Rotorua", "Wanaka"]'::jsonb, 1, $vpq$World Geography$vpq$, 'easy'),
(19, $vpq$Geography$vpq$, $vpq$What is the smallest US state by area?$vpq$, '["Delaware", "Connecticut", "Rhode Island", "Vermont"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(20, $vpq$Sport$vpq$, $vpq$Which New Zealand golfer became world number one at age 17 in 2015?$vpq$, '["Bob Charles", "Michael Campbell", "Danny Lee", "Lydia Ko"]'::jsonb, 3, $vpq$Sport$vpq$, 'medium'),
(21, $vpq$General Knowledge$vpq$, $vpq$What does the abbreviation RSVP mean in French?$vpq$, '["Please reply", "Dress formally", "Bring a plate", "Come early"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'easy'),
(22, $vpq$Sport$vpq$, $vpq$Which Adelaide ground hosts home AFL games for both the Adelaide Crows and Port Adelaide?$vpq$, '["The Gabba", "Adelaide Oval", "Optus Stadium", "Marvel Stadium"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(23, $vpq$History$vpq$, $vpq$In 1919 Ross and Keith Smith flew from England to which Australian city?$vpq$, '["Sydney", "Perth", "Darwin", "Adelaide"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(24, $vpq$Food & Drink$vpq$, $vpq$Which Mexican dish is tortilla chips topped with melted cheese?$vpq$, '["Burritos", "Quesadillas", "Enchiladas", "Nachos"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'easy'),
(25, $vpq$Australiana$vpq$, $vpq$Which highway circles the whole of mainland Australia?$vpq$, '["Highway 1", "Pacific Highway", "Hume Highway", "Stuart Highway"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(26, $vpq$Australiana$vpq$, $vpq$The Pinnacles Desert is in which state?$vpq$, '["South Australia", "Western Australia", "Victoria", "Queensland"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'medium'),
(27, $vpq$General Knowledge$vpq$, $vpq$What is a person who collects coins called?$vpq$, '["Bibliophile", "Phillumenist", "Numismatist", "Philatelist"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'medium'),
(28, $vpq$Geography$vpq$, $vpq$Which is the capital of Canada's province of Quebec?$vpq$, '["Ottawa", "Montreal", "Toronto", "Quebec City"]'::jsonb, 3, $vpq$World Geography$vpq$, 'medium'),
(29, $vpq$Geography$vpq$, $vpq$What is the capital of Peru?$vpq$, '["Lima", "Quito", "Bogota", "La Paz"]'::jsonb, 0, $vpq$World Geography$vpq$, 'easy'),
(30, $vpq$Film & TV$vpq$, $vpq$What is the name of the pub in Coronation Street?$vpq$, '["The Dog in the Pond", "The Rovers Return", "The Queen Vic", "The Woolpack"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'medium'),
(31, $vpq$Music$vpq$, $vpq$Which Beatle was the drummer?$vpq$, '["George Harrison", "Paul McCartney", "Ringo Starr", "John Lennon"]'::jsonb, 2, $vpq$Music$vpq$, 'easy'),
(32, $vpq$Sport$vpq$, $vpq$What is the name of the New Zealand women's national rugby union team?$vpq$, '["Football Ferns", "Silver Ferns", "White Ferns", "Black Ferns"]'::jsonb, 3, $vpq$Sport$vpq$, 'medium'),
(33, $vpq$Australiana$vpq$, $vpq$Which river forms much of the border between New South Wales and Victoria?$vpq$, '["Murray River", "Murrumbidgee River", "Lachlan River", "Goulburn River"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(34, $vpq$Science & Nature$vpq$, $vpq$Which Australian mammal has venomous spurs on its hind legs?$vpq$, '["The quoll", "The platypus", "The echidna", "The wombat"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'hard'),
(35, $vpq$Science & Nature$vpq$, $vpq$What is the main food of the numbat, a small Australian marsupial?$vpq$, '["Eucalyptus leaves", "Grass seeds", "Termites", "Fruit"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(36, $vpq$Geography$vpq$, $vpq$Which sea lies between Turkey and Ukraine?$vpq$, '["Caspian Sea", "Aegean Sea", "Baltic Sea", "Black Sea"]'::jsonb, 3, $vpq$World Geography$vpq$, 'easy'),
(37, $vpq$Australiana$vpq$, $vpq$Which pink lake is on Middle Island off the coast of Western Australia?$vpq$, '["Lake Hillier", "Lake Gairdner", "Lake Eyre", "Lake Mungo"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(38, $vpq$History$vpq$, $vpq$In which year was Uluru handed back to its traditional owners?$vpq$, '["1967", "1985", "1992", "2000"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(39, $vpq$Film & TV$vpq$, $vpq$Which New Zealand director won the Palme d'Or at Cannes for The Piano?$vpq$, '["Peter Jackson", "Taika Waititi", "Jane Campion", "Niki Caro"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'hard'),
(40, $vpq$Science & Nature$vpq$, $vpq$Which element is named after the Greek word for the Sun?$vpq$, '["Hydrogen", "Solarium", "Sulfur", "Helium"]'::jsonb, 3, $vpq$Science$vpq$, 'medium'),
(41, $vpq$Food & Drink$vpq$, $vpq$New Zealand's Marmite is made by which health food company?$vpq$, '["Sanitarium", "Fonterra", "Arnott''s", "Heinz Wattie''s"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(42, $vpq$Geography$vpq$, $vpq$What is the capital of Myanmar?$vpq$, '["Mandalay", "Naypyidaw", "Bago", "Yangon"]'::jsonb, 1, $vpq$World Geography$vpq$, 'hard'),
(43, $vpq$Sport$vpq$, $vpq$Which Australian city hosts the Tour Down Under cycling race?$vpq$, '["Melbourne", "Canberra", "Adelaide", "Perth"]'::jsonb, 2, $vpq$Sport$vpq$, 'medium'),
(44, $vpq$Science & Nature$vpq$, $vpq$Which part of the eye controls the size of the pupil?$vpq$, '["Lens", "Cornea", "Retina", "Iris"]'::jsonb, 3, $vpq$Science$vpq$, 'easy'),
(45, $vpq$Geography$vpq$, $vpq$What is the capital of Vietnam?$vpq$, '["Hanoi", "Hue", "Ho Chi Minh City", "Da Nang"]'::jsonb, 0, $vpq$World Geography$vpq$, 'easy'),
(46, $vpq$Music$vpq$, $vpq$In which city was the Big Day Out festival first held in 1992?$vpq$, '["Auckland", "Sydney", "Brisbane", "Melbourne"]'::jsonb, 1, $vpq$Music$vpq$, 'hard'),
(47, $vpq$Music$vpq$, $vpq$Which Australian singer fronted Divinyls, known for the song I Touch Myself?$vpq$, '["Tina Arena", "Wendy Matthews", "Chrissy Amphlett", "Olivia Newton-John"]'::jsonb, 2, $vpq$Music$vpq$, 'medium'),
(48, $vpq$Food & Drink$vpq$, $vpq$The Violet Crumble was first made in which Australian city?$vpq$, '["Hobart", "Adelaide", "Sydney", "Melbourne"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'hard'),
(49, $vpq$Science & Nature$vpq$, $vpq$Marble is which type of rock?$vpq$, '["Metamorphic", "Volcanic", "Igneous", "Sedimentary"]'::jsonb, 0, $vpq$Science$vpq$, 'easy'),
(50, $vpq$Science & Nature$vpq$, $vpq$In which animal does the male carry the young until birth?$vpq$, '["Octopus", "Seahorse", "Penguin", "Kangaroo"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'medium'),
(51, $vpq$Australiana$vpq$, $vpq$Which Australian state has Hervey Bay, where humpback whales rest on their migration?$vpq$, '["Western Australia", "Victoria", "Queensland", "New South Wales"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'easy'),
(52, $vpq$Food & Drink$vpq$, $vpq$The pavlova is named after a dancer of which nationality?$vpq$, '["New Zealander", "French", "Australian", "Russian"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(53, $vpq$Music$vpq$, $vpq$Which musical term describes singing without any instrumental accompaniment?$vpq$, '["A cappella", "Crescendo", "Staccato", "Sotto voce"]'::jsonb, 0, $vpq$Music$vpq$, 'easy'),
(54, $vpq$Music$vpq$, $vpq$From which country did the group ABBA come?$vpq$, '["Finland", "Sweden", "Norway", "Denmark"]'::jsonb, 1, $vpq$Music$vpq$, 'easy'),
(55, $vpq$Science & Nature$vpq$, $vpq$Which large flightless New Zealand bird was thought extinct until it was rediscovered in 1948?$vpq$, '["Weka", "Kiwi", "Takahe", "Moa"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'hard'),
(56, $vpq$Food & Drink$vpq$, $vpq$Castlemaine Perkins, the maker of XXXX beer, has its home brewery in which Australian city?$vpq$, '["Canberra", "Adelaide", "Perth", "Brisbane"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(57, $vpq$General Knowledge$vpq$, $vpq$How many letters are in the modern Greek alphabet?$vpq$, '["24", "26", "22", "28"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'medium'),
(58, $vpq$Geography$vpq$, $vpq$Which sea in the Atlantic Ocean has no coastline and is named for a type of seaweed?$vpq$, '["Caribbean Sea", "Sargasso Sea", "Irish Sea", "Labrador Sea"]'::jsonb, 1, $vpq$World Geography$vpq$, 'hard'),
(59, $vpq$Science & Nature$vpq$, $vpq$What is the lightest metal, and the least dense solid element?$vpq$, '["Magnesium", "Aluminium", "Lithium", "Sodium"]'::jsonb, 2, $vpq$Science$vpq$, 'medium'),
(60, $vpq$History$vpq$, $vpq$In which year did the last convict ship arrive in Western Australia?$vpq$, '["1901", "1840", "1851", "1868"]'::jsonb, 3, $vpq$History$vpq$, 'hard'),
(61, $vpq$General Knowledge$vpq$, $vpq$What does the G in GPS stand for?$vpq$, '["Global", "Geographic", "General", "Gravity"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'easy'),
(62, $vpq$Australiana$vpq$, $vpq$Uluru lies about 335 kilometres south-west of which Australian town?$vpq$, '["Broken Hill", "Alice Springs", "Mount Isa", "Katherine"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'medium'),
(63, $vpq$Food & Drink$vpq$, $vpq$In which Victorian city was the Chiko Roll invented?$vpq$, '["Ballarat", "Wodonga", "Bendigo", "Geelong"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'hard'),
(64, $vpq$Film & TV$vpq$, $vpq$Which Australian film from 1992 starred Paul Mercurio as a ballroom dancer?$vpq$, '["Babe", "Shine", "Muriel''s Wedding", "Strictly Ballroom"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'medium'),
(65, $vpq$Science & Nature$vpq$, $vpq$What is the name of the process by which cells divide to produce two identical daughter cells?$vpq$, '["Mitosis", "Diffusion", "Meiosis", "Osmosis"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(66, $vpq$Sport$vpq$, $vpq$In which sport do you compete for the green jacket?$vpq$, '["Tennis", "Golf", "Polo", "Cricket"]'::jsonb, 1, $vpq$Sport$vpq$, 'easy'),
(67, $vpq$Music$vpq$, $vpq$Which rapper released the 2014 hit Fancy?$vpq$, '["Nicki Minaj", "Macklemore", "Iggy Azalea", "Eminem"]'::jsonb, 2, $vpq$Music$vpq$, 'medium'),
(68, $vpq$Science & Nature$vpq$, $vpq$How many days does Mercury take to orbit the Sun, to the nearest day?$vpq$, '["225", "365", "58", "88"]'::jsonb, 3, $vpq$Science$vpq$, 'medium'),
(69, $vpq$Film & TV$vpq$, $vpq$Taika Waititi directed which 2016 film about a boy and his foster uncle in the New Zealand bush?$vpq$, '["Hunt for the Wilderpeople", "Eagle vs Shark", "Jojo Rabbit", "Boy"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(70, $vpq$History$vpq$, $vpq$Who was the first woman elected to an Australian parliament, in 1921?$vpq$, '["Julia Gillard", "Edith Cowan", "Dame Dorothy Tangney", "Enid Lyons"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(71, $vpq$General Knowledge$vpq$, $vpq$In standard English Scrabble, how many points is the tile Z worth?$vpq$, '["5", "12", "10", "8"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'medium'),
(72, $vpq$History$vpq$, $vpq$The Burke and Wills expedition aimed to cross Australia from Melbourne to which gulf?$vpq$, '["Spencer Gulf", "Joseph Bonaparte Gulf", "Gulf St Vincent", "Gulf of Carpentaria"]'::jsonb, 3, $vpq$History$vpq$, 'medium'),
(73, $vpq$History$vpq$, $vpq$In which year did the High Court of Australia deliver the Mabo decision?$vpq$, '["1992", "1983", "2001", "1975"]'::jsonb, 0, $vpq$History$vpq$, 'medium'),
(74, $vpq$Science & Nature$vpq$, $vpq$In which year did the last known thylacine die in Hobart's Beaumaris Zoo?$vpq$, '["1969", "1936", "1952", "1901"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'medium'),
(75, $vpq$Food & Drink$vpq$, $vpq$Which fruit is dried to make a prune?$vpq$, '["Apricot", "Fig", "Plum", "Grape"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'easy'),
(76, $vpq$Music$vpq$, $vpq$In which city did the band Crowded House form?$vpq$, '["Sydney", "London", "Auckland", "Melbourne"]'::jsonb, 3, $vpq$Music$vpq$, 'hard'),
(77, $vpq$Film & TV$vpq$, $vpq$Which was the first full-length feature film made entirely with computer animation?$vpq$, '["Toy Story", "A Bug''s Life", "Shrek", "Antz"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(78, $vpq$Science & Nature$vpq$, $vpq$Which layer of the atmosphere is closest to Earth's surface?$vpq$, '["Thermosphere", "Troposphere", "Mesosphere", "Stratosphere"]'::jsonb, 1, $vpq$Science$vpq$, 'medium'),
(79, $vpq$Science & Nature$vpq$, $vpq$Which dolphin, found only off New Zealand's North Island, is one of the world's rarest?$vpq$, '["Dusky dolphin", "Hourglass dolphin", "Maui dolphin", "Risso''s dolphin"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(80, $vpq$General Knowledge$vpq$, $vpq$What is a polygon with twelve sides called?$vpq$, '["Decagon", "Hexagon", "Dodecahedron", "Dodecagon"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'medium'),
(81, $vpq$General Knowledge$vpq$, $vpq$What nationality was Louis Braille, who invented the Braille reading system?$vpq$, '["French", "German", "English", "Italian"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'easy'),
(82, $vpq$Music$vpq$, $vpq$Which Australian pop star's debut single in 1987 was a cover of The Loco-Motion?$vpq$, '["Tina Arena", "Kylie Minogue", "Natalie Imbruglia", "Dannii Minogue"]'::jsonb, 1, $vpq$Music$vpq$, 'medium'),
(83, $vpq$Sport$vpq$, $vpq$Which sprinter won the men's 100 metres at the 2000 Sydney Olympics?$vpq$, '["Obadele Thompson", "Donovan Bailey", "Maurice Greene", "Ato Boldon"]'::jsonb, 2, $vpq$Sport$vpq$, 'hard'),
(84, $vpq$Film & TV$vpq$, $vpq$Which UK soap is set in the fictional borough of Walford?$vpq$, '["Hollyoaks", "Emmerdale", "Coronation Street", "EastEnders"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'easy'),
(85, $vpq$Music$vpq$, $vpq$Which AC/DC album, released in 1980, became a worldwide best seller?$vpq$, '["Back in Black", "Powerage", "Highway to Hell", "Let There Be Rock"]'::jsonb, 0, $vpq$Music$vpq$, 'medium'),
(86, $vpq$General Knowledge$vpq$, $vpq$What does the Mohs scale measure?$vpq$, '["Earthquake strength", "Mineral hardness", "Wind speed", "Acidity"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'medium'),
(87, $vpq$History$vpq$, $vpq$In which year did Australians vote in a referendum to count Aboriginal people in the Census?$vpq$, '["1951", "1975", "1967", "1983"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(88, $vpq$Science & Nature$vpq$, $vpq$What does the thorny devil lizard of the Australian desert mainly eat?$vpq$, '["Seeds", "Flies", "Beetles", "Ants"]'::jsonb, 3, $vpq$Nature & Animals$vpq$, 'medium'),
(89, $vpq$Science & Nature$vpq$, $vpq$Which Australian marsupial has fingerprints almost identical to human fingerprints?$vpq$, '["Koala", "Kangaroo", "Wombat", "Tasmanian devil"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'medium'),
(90, $vpq$General Knowledge$vpq$, $vpq$What does the S in SCUBA stand for?$vpq$, '["Submarine", "Self-contained", "Safe", "Surface"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'medium'),
(91, $vpq$Food & Drink$vpq$, $vpq$Haigh's Chocolates is based in which Australian city?$vpq$, '["Brisbane", "Perth", "Adelaide", "Melbourne"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'medium'),
(92, $vpq$Australiana$vpq$, $vpq$Which South Australian city is nicknamed the Crossroads of Australia?$vpq$, '["Whyalla", "Mount Gambier", "Port Lincoln", "Port Augusta"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(93, $vpq$Science & Nature$vpq$, $vpq$How many planets in our solar system have rings?$vpq$, '["Four", "One", "Six", "Two"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(94, $vpq$Australiana$vpq$, $vpq$Which bridge links Hobart's CBD to the Eastern Shore across the Derwent River?$vpq$, '["Story Bridge", "Tasman Bridge", "Westgate Bridge", "Anzac Bridge"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'hard'),
(95, $vpq$Science & Nature$vpq$, $vpq$Which bacterium did Barry Marshall and Robin Warren show to be a cause of stomach ulcers?$vpq$, '["Streptococcus", "Salmonella", "Helicobacter pylori", "Escherichia coli"]'::jsonb, 2, $vpq$Science$vpq$, 'hard'),
(96, $vpq$History$vpq$, $vpq$In which year did Captain James Cook first land at Botany Bay?$vpq$, '["1802", "1788", "1642", "1770"]'::jsonb, 3, $vpq$History$vpq$, 'easy'),
(97, $vpq$Science & Nature$vpq$, $vpq$What is Australia's largest bird of prey?$vpq$, '["Wedge-tailed eagle", "White-bellied sea eagle", "Brown falcon", "Whistling kite"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'medium'),
(98, $vpq$Geography$vpq$, $vpq$Marrakech is a famous city in which country?$vpq$, '["Egypt", "Morocco", "Tunisia", "Algeria"]'::jsonb, 1, $vpq$World Geography$vpq$, 'medium'),
(99, $vpq$History$vpq$, $vpq$Which New Zealand Prime Minister led the country from 1999 to 2008?$vpq$, '["Jacinda Ardern", "Jenny Shipley", "Helen Clark", "David Lange"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(100, $vpq$General Knowledge$vpq$, $vpq$What does the Australian slang word smoko mean?$vpq$, '["A barbecue", "A type of cigarette", "A pub meal", "A work break"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'easy');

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
