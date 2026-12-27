-- =====================================================================
-- Trivia bank load: 2027-01-11-batch-monday.json (100 questions), Jobs row 344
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
(1, $vpq$Sport$vpq$, $vpq$Which 1920s champion gave her name to the Australian Open women's singles trophy?$vpq$, '["Daphne Akhurst", "Nancye Wynne Bolton", "Joan Hartigan", "Thelma Coyne Long"]'::jsonb, 0, $vpq$Sport$vpq$, 'hard'),
(2, $vpq$Sport$vpq$, $vpq$Which Davis Cup captain led Australia to 16 titles between 1939 and 1967?$vpq$, '["Harry Hopman", "Roy Emerson", "Tony Roche", "Neale Fraser"]'::jsonb, 0, $vpq$Sport$vpq$, 'medium'),
(3, $vpq$Sport$vpq$, $vpq$Which Australian cricketer scored 229 not out in 1997, the first double century in one-day internationals?$vpq$, '["Meg Lanning", "Belinda Clark", "Sachin Tendulkar", "Karen Rolton"]'::jsonb, 1, $vpq$Sport$vpq$, 'hard'),
(4, $vpq$Sport$vpq$, $vpq$Which team won the first Big Bash League title, in the 2011-12 season?$vpq$, '["Brisbane Heat", "Perth Scorchers", "Sydney Sixers", "Melbourne Stars"]'::jsonb, 2, $vpq$Sport$vpq$, 'medium'),
(5, $vpq$Sport$vpq$, $vpq$In cricket, what does LBW stand for?$vpq$, '["Left bat wicket", "Leg before wicket", "Long ball wide", "Leg behind wicket"]'::jsonb, 1, $vpq$Sport$vpq$, 'easy'),
(6, $vpq$Sport$vpq$, $vpq$A batter who leaves the crease to play a ball, misses it and is not going for a run, is out how when the keeper breaks the wicket?$vpq$, '["Stumped", "Bowled", "Run out", "Hit wicket"]'::jsonb, 0, $vpq$Sport$vpq$, 'easy'),
(7, $vpq$Sport$vpq$, $vpq$In T20 cricket, what is the name for the first six overs, when only two fielders may be outside the circle?$vpq$, '["Super over", "Free hit", "Powerplay", "Death overs"]'::jsonb, 2, $vpq$Sport$vpq$, 'medium'),
(8, $vpq$Sport$vpq$, $vpq$In tennis, what is it called when a server misses both serves in one point?$vpq$, '["An ace", "A double fault", "A foot fault", "A let"]'::jsonb, 1, $vpq$Sport$vpq$, 'easy'),
(9, $vpq$Sport$vpq$, $vpq$Which Australian won the 1951 men's doubles calendar-year Grand Slam with partner Ken McGregor?$vpq$, '["Lew Hoad", "Ken Rosewall", "Frank Sedgman", "Mervyn Rose"]'::jsonb, 2, $vpq$Sport$vpq$, 'hard'),
(10, $vpq$Sport$vpq$, $vpq$Which Queensland-born golfer won the 1991 Open Championship at Royal Birkdale?$vpq$, '["Peter Senior", "Greg Norman", "Wayne Grady", "Ian Baker-Finch"]'::jsonb, 3, $vpq$Sport$vpq$, 'medium'),
(11, $vpq$Australiana$vpq$, $vpq$The Tangalooma Wrecks, sunken ships popular with snorkellers, lie off which Queensland island?$vpq$, '["Bribie Island", "Hamilton Island", "Moreton Island", "Magnetic Island"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'medium'),
(12, $vpq$Australiana$vpq$, $vpq$Which small island fort in Sydney Harbour was once nicknamed Pinchgut?$vpq$, '["Garden Island", "Bare Island", "Fort Denison", "Shark Island"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'medium'),
(13, $vpq$Australiana$vpq$, $vpq$In 1979 the Shire of which Western Australian town fined NASA for littering with Skylab debris?$vpq$, '["Geraldton", "Albany", "Bunbury", "Esperance"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(14, $vpq$Australiana$vpq$, $vpq$Wittenoom, an abandoned Pilbara town in Western Australia, was built around mining which hazardous mineral?$vpq$, '["Blue asbestos", "Lead", "Uranium", "Coal"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(15, $vpq$Australiana$vpq$, $vpq$The Lark Quarry dinosaur stampede site lies about 110 km south-west of which outback Queensland town?$vpq$, '["Winton", "Cloncurry", "Longreach", "Charleville"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(16, $vpq$Australiana$vpq$, $vpq$Orange in central-west New South Wales sits near which extinct shield volcano?$vpq$, '["Mount Kaputar", "Mount Warning", "Mount Dromedary", "Mount Canobolas"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(17, $vpq$Australiana$vpq$, $vpq$Which Queensland island off Cardwell, crossed by the Thorsborne Trail, is Australia's largest island national park?$vpq$, '["Dunk Island", "Hinchinbrook Island", "Orpheus Island", "Magnetic Island"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'medium'),
(18, $vpq$Australiana$vpq$, $vpq$Which giant eucalypts, found only around Walpole in Western Australia, tower beside the Valley of the Giants Tree Top Walk?$vpq$, '["Karri", "Red tingle", "Jarrah", "Marri"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'medium'),
(19, $vpq$Australiana$vpq$, $vpq$Arkaroola Wilderness Sanctuary lies in which South Australian mountain range?$vpq$, '["Flinders Ranges", "Mount Lofty Ranges", "Gawler Ranges", "Musgrave Ranges"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'medium'),
(20, $vpq$Australiana$vpq$, $vpq$Nhulunbuy, on the Gove Peninsula in East Arnhem Land, was founded around a mine for which ore?$vpq$, '["Iron ore", "Bauxite", "Manganese", "Uranium"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'medium'),
(21, $vpq$Geography$vpq$, $vpq$Ouagadougou is the capital of which West African country?$vpq$, '["Mali", "Niger", "Togo", "Burkina Faso"]'::jsonb, 3, $vpq$World Geography$vpq$, 'medium'),
(22, $vpq$Geography$vpq$, $vpq$Honiara is the capital of which Pacific nation?$vpq$, '["Kiribati", "Samoa", "Solomon Islands", "Papua New Guinea"]'::jsonb, 2, $vpq$World Geography$vpq$, 'easy'),
(23, $vpq$Geography$vpq$, $vpq$Paramaribo is the capital of which South American country?$vpq$, '["Guyana", "Paraguay", "Suriname", "Uruguay"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(24, $vpq$Geography$vpq$, $vpq$Port Louis is the capital of which Indian Ocean island nation?$vpq$, '["Madagascar", "Mauritius", "Seychelles", "Comoros"]'::jsonb, 1, $vpq$World Geography$vpq$, 'medium'),
(25, $vpq$Geography$vpq$, $vpq$The Salar de Uyuni, the world's largest salt flat, is in which country?$vpq$, '["Peru", "Argentina", "Chile", "Bolivia"]'::jsonb, 3, $vpq$World Geography$vpq$, 'easy'),
(26, $vpq$Geography$vpq$, $vpq$Tristan da Cunha, the most remote inhabited island in the world, lies in which ocean?$vpq$, '["Arctic Ocean", "Indian Ocean", "South Atlantic Ocean", "South Pacific Ocean"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(27, $vpq$Geography$vpq$, $vpq$The Bab-el-Mandeb strait links the Red Sea with which gulf?$vpq$, '["Gulf of Aden", "Persian Gulf", "Gulf of Suez", "Gulf of Oman"]'::jsonb, 0, $vpq$World Geography$vpq$, 'hard'),
(28, $vpq$Geography$vpq$, $vpq$The Kerguelen Islands in the southern Indian Ocean are administered by which country?$vpq$, '["Norway", "France", "Australia", "South Africa"]'::jsonb, 1, $vpq$World Geography$vpq$, 'medium'),
(29, $vpq$Geography$vpq$, $vpq$Much of the Pamir Mountains, known as the Roof of the World, lies in which country?$vpq$, '["Mongolia", "Nepal", "Kazakhstan", "Tajikistan"]'::jsonb, 3, $vpq$World Geography$vpq$, 'medium'),
(30, $vpq$Geography$vpq$, $vpq$The Kamchatka Peninsula, with its chain of volcanoes, is part of which country?$vpq$, '["Japan", "Canada", "Russia", "China"]'::jsonb, 2, $vpq$World Geography$vpq$, 'easy'),
(31, $vpq$Food & Drink$vpq$, $vpq$Rendang, a slow-cooked coconut beef dish, is mainly associated with the Minangkabau people of which island?$vpq$, '["Borneo", "Bali", "Java", "Sumatra"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(32, $vpq$Food & Drink$vpq$, $vpq$Tempeh, a cake of fermented soybeans, originated in which country?$vpq$, '["Japan", "Thailand", "Indonesia", "South Korea"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'medium'),
(33, $vpq$Food & Drink$vpq$, $vpq$Arancini, the stuffed, breadcrumbed and deep-fried Italian snacks, are made mainly from which grain?$vpq$, '["Rice", "Couscous", "Barley", "Quinoa"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'easy'),
(34, $vpq$Food & Drink$vpq$, $vpq$Rutherglen in Victoria is known for which bold red grape, a cross of Peloursin and Syrah?$vpq$, '["Durif", "Tempranillo", "Grenache", "Mourvedre"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(35, $vpq$Food & Drink$vpq$, $vpq$A pasta sauce of guanciale, pecorino and tomato originated in which central Italian town?$vpq$, '["Spoleto", "Amatrice", "Norcia", "Orvieto"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'hard'),
(36, $vpq$Food & Drink$vpq$, $vpq$The New Zealand Afghan biscuit gets its crunch from which breakfast cereal?$vpq$, '["Cornflakes", "Rice Bubbles", "Muesli", "Weet-Bix"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'easy'),
(37, $vpq$Food & Drink$vpq$, $vpq$In 1967 New Zealand growers renamed the tree tomato as which fruit?$vpq$, '["Feijoa", "Loquat", "Tamarillo", "Kiwano"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'medium'),
(38, $vpq$Food & Drink$vpq$, $vpq$Australia's native stingless bees store their honey in pots called what?$vpq$, '["Bush combs", "Sugarbags", "Wattle pods", "Honey jars"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'hard'),
(39, $vpq$Food & Drink$vpq$, $vpq$Which chocolate bar launched by MacRobertson's in Australia in 1950 has peanuts, nougat, caramel and biscuit?$vpq$, '["Cherry Ripe", "Violet Crumble", "Picnic", "Crunchie"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'easy'),
(40, $vpq$Food & Drink$vpq$, $vpq$Melbourne's 'magic' coffee pairs a double ristretto with what?$vpq$, '["Chocolate syrup", "Steamed milk", "Cold milk", "Whipped cream"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'medium'),
(41, $vpq$General Knowledge$vpq$, $vpq$Which two skills does NAPLAN test in Australian schools?$vpq$, '["Sport and health", "Art and music", "Science and history", "Literacy and numeracy"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'easy'),
(42, $vpq$General Knowledge$vpq$, $vpq$What does the 'HSC' that New South Wales students sit stand for?$vpq$, '["High School Credit", "Higher Skills Certificate", "Higher School Certificate", "Higher Studies Course"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'easy'),
(43, $vpq$General Knowledge$vpq$, $vpq$Which Australian service began teaching children on remote outback stations by radio in 1951?$vpq$, '["School of the Air", "Country Women''s Association", "Bush Church Aid", "Royal Flying Doctor Service"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'easy'),
(44, $vpq$General Knowledge$vpq$, $vpq$Which city's public transport smartcard is called SmartRider?$vpq$, '["Brisbane", "Hobart", "Adelaide", "Perth"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'easy'),
(45, $vpq$General Knowledge$vpq$, $vpq$The thick white sunscreen paste cricketers and lifesavers wear on their noses is based on an oxide of which metal?$vpq$, '["Zinc", "Lead", "Iron", "Tin"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'medium'),
(46, $vpq$General Knowledge$vpq$, $vpq$In Australia, what is a 'democracy sausage'?$vpq$, '["A sausage sizzle snack at voting places", "A fundraising dinner for MPs", "A sausage-shaped voting token", "A parliamentary lunch special"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'easy'),
(47, $vpq$General Knowledge$vpq$, $vpq$Which telegraph pioneer's wife Alice gave her name to a central Australian town?$vpq$, '["John McDouall Stuart", "Charles Todd", "John Forrest", "Ernest Giles"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'medium'),
(48, $vpq$General Knowledge$vpq$, $vpq$Ethernet, the standard for wired office networks, was developed in the 1970s at which company's research centre?$vpq$, '["Xerox", "Intel", "IBM", "Apple"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'medium'),
(49, $vpq$General Knowledge$vpq$, $vpq$How many digits does a modern ISBN, the number that identifies a book edition, have?$vpq$, '["10", "13", "16", "8"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'easy'),
(50, $vpq$General Knowledge$vpq$, $vpq$What was the first product scanned with a barcode at a US supermarket in 1974?$vpq$, '["A loaf of bread", "A pack of chewing gum", "A bottle of milk", "A can of soup"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'medium'),
(51, $vpq$History$vpq$, $vpq$Which French explorer met the First Fleet off Botany Bay in January 1788?$vpq$, '["Baudin", "La Perouse", "Dumont d''Urville", "Bougainville"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(52, $vpq$History$vpq$, $vpq$What was Australia's first newspaper, first printed in Sydney in 1803?$vpq$, '["The Australian", "The Argus", "The Sydney Gazette", "The Sydney Herald"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(53, $vpq$History$vpq$, $vpq$Which stream supplied fresh water to the fledgling colony at Sydney Cove?$vpq$, '["Parramatta River", "Lane Cove River", "Tank Stream", "Cooks River"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(54, $vpq$History$vpq$, $vpq$In January 1975 which ship struck Hobart's Tasman Bridge, bringing down part of the bridge?$vpq$, '["Derwent Star", "Lake Illawarra", "Southern Cross", "Nella Dan"]'::jsonb, 1, $vpq$History$vpq$, 'hard'),
(55, $vpq$History$vpq$, $vpq$What was the name of the last convict ship to Australia, which docked in January 1868?$vpq$, '["Buffalo", "Success", "Lady Juliana", "Hougoumont"]'::jsonb, 3, $vpq$History$vpq$, 'hard'),
(56, $vpq$History$vpq$, $vpq$In 1936 unemployed men marched from Jarrow to which city to protest about unemployment?$vpq$, '["Manchester", "London", "Birmingham", "Edinburgh"]'::jsonb, 1, $vpq$History$vpq$, 'easy'),
(57, $vpq$History$vpq$, $vpq$Hong Kong Island was ceded to Britain by the treaty that ended which 19th-century war with China?$vpq$, '["Boxer Rebellion", "First Opium War", "Sino-French War", "Taiping Rebellion"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(58, $vpq$History$vpq$, $vpq$Which French king signed the Edict of Nantes in 1598, giving rights to Protestant Huguenots?$vpq$, '["Charles IX", "Francis I", "Louis XIV", "Henry IV"]'::jsonb, 3, $vpq$History$vpq$, 'hard'),
(59, $vpq$History$vpq$, $vpq$Britain's 1926 General Strike was called in support of workers in which industry?$vpq$, '["Shipbuilding", "Coal mining", "Railways", "Cotton"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(60, $vpq$History$vpq$, $vpq$The 1953 Tangiwai disaster, New Zealand's deadliest rail accident, was caused by a flood from which volcano's crater lake?$vpq$, '["Mount Ruapehu", "Mount Taranaki", "Whakaari", "Mount Tarawera"]'::jsonb, 0, $vpq$History$vpq$, 'medium'),
(61, $vpq$Music$vpq$, $vpq$Which Melbourne sampling group released the 2000 album Since I Left You?$vpq$, '["The Presets", "Pnau", "Cut Copy", "The Avalanches"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(62, $vpq$Music$vpq$, $vpq$Which Yolngu singer, born blind on Elcho Island, released a self-titled debut album in 2008?$vpq$, '["Jimmy Little", "Troy Cassar-Daley", "Archie Roach", "Geoffrey Gurrumul Yunupingu"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(63, $vpq$Music$vpq$, $vpq$Which New Zealand band from Dunedin recorded the 2011 hit 'Don't Forget Your Roots'?$vpq$, '["Shihad", "Fat Freddy''s Drop", "Split Enz", "Six60"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(64, $vpq$Music$vpq$, $vpq$Which comedian raised in Western Australia wrote the music and lyrics for the stage musical Matilda?$vpq$, '["Tim Rogers", "Tim Minchin", "Tim Finn", "Tim Freedman"]'::jsonb, 1, $vpq$Music$vpq$, 'easy'),
(65, $vpq$Music$vpq$, $vpq$Which Sydney band topped the Australian charts in 1975 with 'Jump in My Car'?$vpq$, '["Ted Mulry Gang", "Skyhooks", "Hush", "Sherbet"]'::jsonb, 0, $vpq$Music$vpq$, 'hard'),
(66, $vpq$Music$vpq$, $vpq$Einstein on the Beach, a landmark 1976 opera, has music by which minimalist American composer?$vpq$, '["Steve Reich", "Philip Glass", "John Adams", "Aaron Copland"]'::jsonb, 1, $vpq$Music$vpq$, 'medium'),
(67, $vpq$Music$vpq$, $vpq$Which Canadian composer wrote the music for the Lord of the Rings film trilogy?$vpq$, '["James Horner", "Hans Zimmer", "John Williams", "Howard Shore"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(68, $vpq$Music$vpq$, $vpq$Which Greek composer wrote the Oscar-winning score for the 1981 film Chariots of Fire?$vpq$, '["Manos Hadjidakis", "Yanni", "Mikis Theodorakis", "Vangelis"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(69, $vpq$Music$vpq$, $vpq$Which Italian composer wrote the music for the first two Godfather films?$vpq$, '["Ennio Morricone", "Lalo Schifrin", "Henry Mancini", "Nino Rota"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(70, $vpq$Music$vpq$, $vpq$Which 1966 Beach Boys album includes 'God Only Knows' and 'Wouldn't It Be Nice'?$vpq$, '["Pet Sounds", "Endless Summer", "Smiley Smile", "Surfer Girl"]'::jsonb, 0, $vpq$Music$vpq$, 'easy'),
(71, $vpq$Science & Nature$vpq$, $vpq$The sievert is the unit used to measure what?$vpq$, '["Radiation dose", "Electric charge", "Light intensity", "Sound level"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(72, $vpq$Science & Nature$vpq$, $vpq$About how many particles are in one mole of a substance?$vpq$, '["6.02 x 10^13", "6.02 x 10^23", "3.00 x 10^8", "1.38 x 10^-23"]'::jsonb, 1, $vpq$Science$vpq$, 'medium'),
(73, $vpq$Science & Nature$vpq$, $vpq$Fluorine, chlorine, bromine and iodine belong to which group of elements?$vpq$, '["Noble gases", "Alkali metals", "Transition metals", "Halogens"]'::jsonb, 3, $vpq$Science$vpq$, 'easy'),
(74, $vpq$Science & Nature$vpq$, $vpq$Which gene-editing tool earned Jennifer Doudna and Emmanuelle Charpentier the 2020 Chemistry Nobel?$vpq$, '["Mass spectrometry", "CRISPR", "PCR", "Gel electrophoresis"]'::jsonb, 1, $vpq$Science$vpq$, 'medium'),
(75, $vpq$Science & Nature$vpq$, $vpq$Which metal, with a melting point of about 30 degrees Celsius, can melt in your hand?$vpq$, '["Lead", "Tin", "Gallium", "Titanium"]'::jsonb, 2, $vpq$Science$vpq$, 'medium'),
(76, $vpq$Science & Nature$vpq$, $vpq$Which Sydney-born chemist, completely deaf by the age of 20, won the 1975 Nobel Prize in Chemistry?$vpq$, '["John Cornforth", "Barry Marshall", "Peter Doherty", "Howard Florey"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(77, $vpq$Science & Nature$vpq$, $vpq$The element vanadium is named after Vanadis, a goddess in which mythology?$vpq$, '["Norse", "Roman", "Greek", "Egyptian"]'::jsonb, 0, $vpq$Science$vpq$, 'hard'),
(78, $vpq$Science & Nature$vpq$, $vpq$Which radioactive element is used in many household smoke detectors?$vpq$, '["Polonium", "Uranium", "Radon", "Americium"]'::jsonb, 3, $vpq$Science$vpq$, 'easy'),
(79, $vpq$Science & Nature$vpq$, $vpq$Which Swedish village gave its name to four elements, including yttrium and terbium?$vpq$, '["Visby", "Uppsala", "Kiruna", "Ytterby"]'::jsonb, 3, $vpq$Science$vpq$, 'hard'),
(80, $vpq$Science & Nature$vpq$, $vpq$Which type of ultraviolet radiation is the main cause of sunburn?$vpq$, '["UVA", "UVC", "UVB", "Vacuum UV"]'::jsonb, 2, $vpq$Science$vpq$, 'easy'),
(81, $vpq$Science & Nature$vpq$, $vpq$Which bird of southern Australia's semi-arid scrub builds a compost-heated nest mound to incubate its eggs?$vpq$, '["Bush stone-curlew", "Emu", "Malleefowl", "Brolga"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(82, $vpq$Science & Nature$vpq$, $vpq$Which shrimp stuns prey with a shockwave created by snapping an oversized claw?$vpq$, '["Pistol shrimp", "Brine shrimp", "Tiger prawn", "Ghost shrimp"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'medium'),
(83, $vpq$Science & Nature$vpq$, $vpq$Which fish shoots jets of water to knock insects off leaves above the surface?$vpq$, '["Flying fish", "Remora", "Pufferfish", "Archerfish"]'::jsonb, 3, $vpq$Nature & Animals$vpq$, 'easy'),
(84, $vpq$Science & Nature$vpq$, $vpq$Which amphibious fish uses its pectoral fins to move across mudflats?$vpq$, '["Mudskipper", "Mullet", "Barramundi", "Stonefish"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'easy'),
(85, $vpq$Science & Nature$vpq$, $vpq$The spotted ragged-tooth shark of South Africa is called what in Australia?$vpq$, '["Port Jackson shark", "Wobbegong", "Grey nurse shark", "Bronze whaler"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(86, $vpq$Science & Nature$vpq$, $vpq$Which rare Australian grassland bird is the only member of its family?$vpq$, '["Plains-wanderer", "Brolga", "Australian bustard", "Banded lapwing"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'hard'),
(87, $vpq$Science & Nature$vpq$, $vpq$Which elusive Australian parrot went without a confirmed sighting between 1912 and 1979?$vpq$, '["Swift parrot", "Princess parrot", "Night parrot", "Ground parrot"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'hard'),
(88, $vpq$Science & Nature$vpq$, $vpq$Which is the largest owl on the Australian continent?$vpq$, '["Southern boobook", "Barking owl", "Powerful owl", "Eastern grass owl"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(89, $vpq$Science & Nature$vpq$, $vpq$Which Asian mammal, nicknamed the bearcat, smells like hot buttered popcorn?$vpq$, '["Sun bear", "Red panda", "Binturong", "Clouded leopard"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'easy'),
(90, $vpq$Science & Nature$vpq$, $vpq$Which cat-like predator is the largest carnivore on Madagascar?$vpq$, '["Indri", "Tenrec", "Fossa", "Aye-aye"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(91, $vpq$Film & TV$vpq$, $vpq$Which cinematographer won Oscars for both Blade Runner 2049 and 1917?$vpq$, '["Hoyte van Hoytema", "Roger Deakins", "Emmanuel Lubezki", "Janusz Kaminski"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'medium'),
(92, $vpq$Film & TV$vpq$, $vpq$Which actress played the assassin Villanelle in the thriller Killing Eve?$vpq$, '["Jodie Comer", "Phoebe Waller-Bridge", "Fiona Shaw", "Sandra Oh"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(93, $vpq$Film & TV$vpq$, $vpq$Which 1994 New Zealand film, adapted from Alan Duff's novel, stars Temuera Morrison as Jake Heke?$vpq$, '["Whale Rider", "Heavenly Creatures", "The Piano", "Once Were Warriors"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'medium'),
(94, $vpq$Film & TV$vpq$, $vpq$In the sitcom Gavin & Stacey, which Welsh seaside town is Stacey from?$vpq$, '["Porthcawl", "Tenby", "Rhyl", "Barry"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'easy'),
(95, $vpq$Film & TV$vpq$, $vpq$Derry Girls follows teenagers in Northern Ireland during which decade?$vpq$, '["The 2000s", "The 1970s", "The 1990s", "The 1980s"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'easy'),
(96, $vpq$Film & TV$vpq$, $vpq$Which broadcaster presented the original ITV run of University Challenge from 1962 to 1987?$vpq$, '["Jeremy Paxman", "Magnus Magnusson", "Bamber Gascoigne", "Alan Whicker"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'hard'),
(97, $vpq$Film & TV$vpq$, $vpq$Which actor played Detective Inspector Alec Hardy in the crime drama Broadchurch?$vpq$, '["Martin Freeman", "David Tennant", "Benedict Cumberbatch", "Idris Elba"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'medium'),
(98, $vpq$Film & TV$vpq$, $vpq$Which Australian musician wrote the screenplay for the 2005 outback western The Proposition?$vpq$, '["Tex Perkins", "Neil Finn", "Paul Kelly", "Nick Cave"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'medium'),
(99, $vpq$Film & TV$vpq$, $vpq$Which Australian actress starred in the 1989 miniseries Bangkok Hilton?$vpq$, '["Naomi Watts", "Toni Collette", "Cate Blanchett", "Nicole Kidman"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'medium'),
(100, $vpq$Film & TV$vpq$, $vpq$The ABC and Netflix drama Pine Gap is set around a secret joint defence facility near which outback town?$vpq$, '["Alice Springs", "Katherine", "Broken Hill", "Coober Pedy"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium');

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
