-- =====================================================================
-- Trivia bank load: 2026-12-28-batch-monday.json (100 questions), Jobs row 344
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
(1, $vpq$Sport$vpq$, $vpq$Who captained Australia to the 1999 Cricket World Cup title?$vpq$, '["Steve Waugh", "Mark Taylor", "Ricky Ponting", "Allan Border"]'::jsonb, 0, $vpq$Sport$vpq$, 'medium'),
(2, $vpq$Australiana$vpq$, $vpq$Port Lincoln, known for its seafood and tuna fishing, is on which South Australian peninsula?$vpq$, '["Yorke Peninsula", "Eyre Peninsula", "Fleurieu Peninsula", "Limestone Coast"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'medium'),
(3, $vpq$Science & Nature$vpq$, $vpq$Which German physicist discovered X-rays in 1895?$vpq$, '["Max Planck", "Heinrich Hertz", "Wilhelm Röntgen", "Otto Hahn"]'::jsonb, 2, $vpq$Science$vpq$, 'medium'),
(4, $vpq$Australiana$vpq$, $vpq$The Big Banana is a landmark in which New South Wales town?$vpq$, '["Port Macquarie", "Ballina", "Byron Bay", "Coffs Harbour"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'easy'),
(5, $vpq$Music$vpq$, $vpq$Which singer was born Reginald Dwight?$vpq$, '["Elton John", "David Bowie", "Freddie Mercury", "Rod Stewart"]'::jsonb, 0, $vpq$Music$vpq$, 'easy'),
(6, $vpq$Science & Nature$vpq$, $vpq$Which plant makes up almost all of a giant panda's diet?$vpq$, '["Eucalyptus", "Bamboo", "Sugarcane", "Ferns"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'easy'),
(7, $vpq$Science & Nature$vpq$, $vpq$Which Australian frog is nicknamed the pobblebonk because of its call?$vpq$, '["Green tree frog", "Corroboree frog", "Eastern banjo frog", "Cane toad"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'hard'),
(8, $vpq$Science & Nature$vpq$, $vpq$What is the world's largest rodent?$vpq$, '["Beaver", "Porcupine", "Muskrat", "Capybara"]'::jsonb, 3, $vpq$Nature & Animals$vpq$, 'medium'),
(9, $vpq$Science & Nature$vpq$, $vpq$Which animal is the largest living carnivorous marsupial?$vpq$, '["Tasmanian devil", "Quoll", "Thylacine", "Dunnart"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'medium'),
(10, $vpq$Science & Nature$vpq$, $vpq$What type of rock forms when lava cools and hardens?$vpq$, '["Sedimentary", "Igneous", "Metamorphic", "Limestone"]'::jsonb, 1, $vpq$Science$vpq$, 'easy'),
(11, $vpq$Geography$vpq$, $vpq$Which salty lake on the border of Israel and Jordan is the lowest land point on Earth?$vpq$, '["Caspian Sea", "Red Sea", "Dead Sea", "Sea of Galilee"]'::jsonb, 2, $vpq$World Geography$vpq$, 'easy'),
(12, $vpq$Food & Drink$vpq$, $vpq$Which pasta shape is named for resembling small ears?$vpq$, '["Farfalle", "Rigatoni", "Conchiglie", "Orecchiette"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'hard'),
(13, $vpq$Geography$vpq$, $vpq$Port Moresby is the capital of which country?$vpq$, '["Papua New Guinea", "Solomon Islands", "Vanuatu", "Fiji"]'::jsonb, 0, $vpq$World Geography$vpq$, 'easy'),
(14, $vpq$History$vpq$, $vpq$Who became the first woman elected to the federal House of Representatives, in 1943?$vpq$, '["Vida Goldstein", "Enid Lyons", "Dorothy Tangney", "Jessie Street"]'::jsonb, 1, $vpq$History$vpq$, 'medium'),
(15, $vpq$Geography$vpq$, $vpq$Vientiane is the capital of which Southeast Asian country?$vpq$, '["Cambodia", "Myanmar", "Laos", "Thailand"]'::jsonb, 2, $vpq$World Geography$vpq$, 'medium'),
(16, $vpq$Geography$vpq$, $vpq$Which Swiss mountain is famous for its distinctive pyramid shape?$vpq$, '["Eiger", "Jungfrau", "Mont Blanc", "Matterhorn"]'::jsonb, 3, $vpq$World Geography$vpq$, 'medium'),
(17, $vpq$General Knowledge$vpq$, $vpq$How many points does the Commonwealth Star on the Australian flag have?$vpq$, '["Seven", "Five", "Six", "Eight"]'::jsonb, 0, $vpq$General Knowledge$vpq$, 'hard'),
(18, $vpq$Australiana$vpq$, $vpq$What is the highest mountain in Tasmania?$vpq$, '["Cradle Mountain", "Mount Ossa", "Mount Wellington", "Frenchmans Cap"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'medium'),
(19, $vpq$History$vpq$, $vpq$In which year did the Black Saturday bushfires burn across Victoria?$vpq$, '["2003", "2013", "2009", "2006"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(20, $vpq$History$vpq$, $vpq$Which Greek city-state was famed for its military training of boys from age seven?$vpq$, '["Athens", "Corinth", "Thebes", "Sparta"]'::jsonb, 3, $vpq$History$vpq$, 'medium'),
(21, $vpq$Science & Nature$vpq$, $vpq$The Mohs scale measures which property of minerals?$vpq$, '["Hardness", "Density", "Colour", "Magnetism"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(22, $vpq$Film & TV$vpq$, $vpq$Which TV series features the Ewing family at Southfork Ranch?$vpq$, '["Dynasty", "Dallas", "Falcon Crest", "Knots Landing"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'medium'),
(23, $vpq$Science & Nature$vpq$, $vpq$The kakapo, a rare New Zealand bird, is the world's heaviest what?$vpq$, '["Owl", "Eagle", "Parrot", "Pigeon"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(24, $vpq$General Knowledge$vpq$, $vpq$What does RSVP stand for in French, meaning please reply?$vpq$, '["Rendez-vous s''il vous plaît", "Réservez s''il vous plaît", "Réponse sur votre place", "Répondez s''il vous plaît"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'medium'),
(25, $vpq$Australiana$vpq$, $vpq$The Pinnacles Desert is near which Western Australian coastal town?$vpq$, '["Cervantes", "Geraldton", "Busselton", "Albany"]'::jsonb, 0, $vpq$Australian Geography$vpq$, 'hard'),
(26, $vpq$Science & Nature$vpq$, $vpq$Which type of electromagnetic radiation has the shortest wavelength?$vpq$, '["X-rays", "Gamma rays", "Ultraviolet", "Microwaves"]'::jsonb, 1, $vpq$Science$vpq$, 'medium'),
(27, $vpq$Sport$vpq$, $vpq$In which sport would you compete for the Stanley Cup?$vpq$, '["Basketball", "Baseball", "Ice hockey", "American football"]'::jsonb, 2, $vpq$Sport$vpq$, 'medium'),
(28, $vpq$Food & Drink$vpq$, $vpq$Which tropical fruit is nicknamed the king of fruits and is known for its strong smell?$vpq$, '["Jackfruit", "Mangosteen", "Lychee", "Durian"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(29, $vpq$Food & Drink$vpq$, $vpq$What is the main ingredient of traditional haggis?$vpq$, '["Sheep offal", "Pork", "Beef mince", "Lamb leg"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'medium'),
(30, $vpq$Science & Nature$vpq$, $vpq$Which element is named after the planet Uranus?$vpq$, '["Plutonium", "Uranium", "Neptunium", "Thorium"]'::jsonb, 1, $vpq$Science$vpq$, 'medium'),
(31, $vpq$History$vpq$, $vpq$Which American architect designed the plan for Canberra?$vpq$, '["Frank Lloyd Wright", "Louis Sullivan", "Walter Burley Griffin", "Daniel Burnham"]'::jsonb, 2, $vpq$History$vpq$, 'medium'),
(32, $vpq$General Knowledge$vpq$, $vpq$What is an esky?$vpq$, '["A type of hat", "A ute tray", "A thong", "A portable cooler"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'easy'),
(33, $vpq$Geography$vpq$, $vpq$Which city is the capital of Slovakia?$vpq$, '["Bratislava", "Ljubljana", "Zagreb", "Budapest"]'::jsonb, 0, $vpq$World Geography$vpq$, 'medium'),
(34, $vpq$Science & Nature$vpq$, $vpq$What is the largest species of deer in the world?$vpq$, '["Red deer", "Moose", "Fallow deer", "Caribou"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'medium'),
(35, $vpq$Australiana$vpq$, $vpq$Lake Burley Griffin in Canberra was formed by damming which river?$vpq$, '["Murrumbidgee River", "Cotter River", "Molonglo River", "Queanbeyan River"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'hard'),
(36, $vpq$General Knowledge$vpq$, $vpq$How many colours are on the Aboriginal flag?$vpq$, '["Two", "Four", "Five", "Three"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'easy'),
(37, $vpq$Music$vpq$, $vpq$Which Welsh singer had the 1960s hit It's Not Unusual?$vpq$, '["Tom Jones", "Engelbert Humperdinck", "Cliff Richard", "Shirley Bassey"]'::jsonb, 0, $vpq$Music$vpq$, 'medium'),
(38, $vpq$Australiana$vpq$, $vpq$The Bungle Bungle Range is in which Western Australian region?$vpq$, '["Pilbara", "Kimberley", "Gascoyne", "Goldfields"]'::jsonb, 1, $vpq$Australian Geography$vpq$, 'hard'),
(39, $vpq$Australiana$vpq$, $vpq$The Glass House Mountains, named by Captain Cook, are in which state?$vpq$, '["New South Wales", "Victoria", "Queensland", "Western Australia"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'easy'),
(40, $vpq$General Knowledge$vpq$, $vpq$Which Australian author wrote the children's classic The Magic Pudding?$vpq$, '["May Gibbs", "Ethel Turner", "Colin Thiele", "Norman Lindsay"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'hard'),
(41, $vpq$Sport$vpq$, $vpq$Which stadium hosted the opening ceremony of the Sydney 2000 Olympic Games?$vpq$, '["Stadium Australia", "Sydney Cricket Ground", "Allianz Stadium", "Olympic Park Aquatic Centre"]'::jsonb, 0, $vpq$Sport$vpq$, 'medium'),
(42, $vpq$Geography$vpq$, $vpq$Which city straddles the Bosphorus strait, linking Europe and Asia?$vpq$, '["Ankara", "Istanbul", "Athens", "Sofia"]'::jsonb, 1, $vpq$World Geography$vpq$, 'easy'),
(43, $vpq$Film & TV$vpq$, $vpq$Which actor played The Dude in the 1998 film The Big Lebowski?$vpq$, '["Jack Nicholson", "Bill Murray", "Jeff Bridges", "John Goodman"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'medium'),
(44, $vpq$History$vpq$, $vpq$Who led the 1930 Salt March in protest at the British salt tax in India?$vpq$, '["Jawaharlal Nehru", "Subhas Chandra Bose", "Muhammad Ali Jinnah", "Mahatma Gandhi"]'::jsonb, 3, $vpq$History$vpq$, 'easy'),
(45, $vpq$Sport$vpq$, $vpq$How many minutes does a standard rugby league match last?$vpq$, '["80", "60", "90", "100"]'::jsonb, 0, $vpq$Sport$vpq$, 'medium'),
(46, $vpq$Music$vpq$, $vpq$Which Australian band is fronted by Dave Faulkner and had the hit What's My Scene?$vpq$, '["The Cruel Sea", "Hoodoo Gurus", "Powderfinger", "The Triffids"]'::jsonb, 1, $vpq$Music$vpq$, 'hard'),
(47, $vpq$Science & Nature$vpq$, $vpq$Which New South Wales town's radio telescope helped broadcast the 1969 Moon landing to the world?$vpq$, '["Dubbo", "Narrabri", "Parkes", "Coonabarabran"]'::jsonb, 2, $vpq$Science$vpq$, 'hard'),
(48, $vpq$Sport$vpq$, $vpq$Which AFL club is nicknamed the Swans?$vpq$, '["Geelong", "Fremantle", "Hawthorn", "Sydney"]'::jsonb, 3, $vpq$Sport$vpq$, 'easy'),
(49, $vpq$Geography$vpq$, $vpq$Which African waterfall is known locally as the smoke that thunders?$vpq$, '["Victoria Falls", "Iguazu Falls", "Angel Falls", "Niagara Falls"]'::jsonb, 0, $vpq$World Geography$vpq$, 'medium'),
(50, $vpq$Food & Drink$vpq$, $vpq$Baba ghanoush is a dip made mainly from which vegetable?$vpq$, '["Zucchini", "Eggplant", "Capsicum", "Pumpkin"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'medium'),
(51, $vpq$Science & Nature$vpq$, $vpq$Which Australian astrophysicist shared the 2011 Nobel Prize in Physics for discovering that the universe's expansion is speeding up?$vpq$, '["Fred Hollows", "Peter Doherty", "Brian Schmidt", "Brian Cox"]'::jsonb, 2, $vpq$Science$vpq$, 'medium'),
(52, $vpq$Film & TV$vpq$, $vpq$Which actress voiced Elsa in the Disney film Frozen?$vpq$, '["Kristen Bell", "Demi Lovato", "Julie Andrews", "Idina Menzel"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'easy'),
(53, $vpq$Sport$vpq$, $vpq$Which Australian cricketer is nicknamed The Don?$vpq$, '["Donald Bradman", "Allan Border", "Steve Waugh", "Ricky Ponting"]'::jsonb, 0, $vpq$Sport$vpq$, 'easy'),
(54, $vpq$General Knowledge$vpq$, $vpq$What number is represented by the Roman numeral MM?$vpq$, '["1100", "2000", "1000", "200"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'easy'),
(55, $vpq$Food & Drink$vpq$, $vpq$Which nut, native to Australia, is named after a Scottish-Australian chemist?$vpq$, '["Brazil nut", "Pecan", "Macadamia", "Hazelnut"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'medium'),
(56, $vpq$Australiana$vpq$, $vpq$Adelaide sits on the shore of which gulf?$vpq$, '["Spencer Gulf", "Gulf of Carpentaria", "Joseph Bonaparte Gulf", "Gulf St Vincent"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium'),
(57, $vpq$Science & Nature$vpq$, $vpq$The Sydney funnel-web is what type of animal?$vpq$, '["Spider", "Snake", "Scorpion", "Beetle"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'easy'),
(58, $vpq$Music$vpq$, $vpq$Which rock band wrote the rock opera Tommy?$vpq$, '["Pink Floyd", "The Who", "Genesis", "Yes"]'::jsonb, 1, $vpq$Music$vpq$, 'medium'),
(59, $vpq$Sport$vpq$, $vpq$The Stawell Gift, held in country Victoria each Easter, is a famous handicap race in which sport?$vpq$, '["Cycling", "Harness racing", "Sprinting", "Rowing"]'::jsonb, 2, $vpq$Sport$vpq$, 'medium'),
(60, $vpq$Music$vpq$, $vpq$Helen Reddy, born in Melbourne, had a 1972 hit with which song?$vpq$, '["Delta Dawn", "Angie Baby", "Ruby Red Dress", "I Am Woman"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(61, $vpq$Geography$vpq$, $vpq$Which country has the city of Timbuktu?$vpq$, '["Mali", "Niger", "Chad", "Senegal"]'::jsonb, 0, $vpq$World Geography$vpq$, 'medium'),
(62, $vpq$Music$vpq$, $vpq$Which musical instrument has pedals, 47 strings and a triangular frame?$vpq$, '["Cello", "Harp", "Lute", "Zither"]'::jsonb, 1, $vpq$Music$vpq$, 'medium'),
(63, $vpq$General Knowledge$vpq$, $vpq$What does the Australian slang word servo refer to?$vpq$, '["Servant", "Sandwich", "Service station", "Supermarket"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'easy'),
(64, $vpq$General Knowledge$vpq$, $vpq$Which gemstone is traditionally the birthstone for April?$vpq$, '["Emerald", "Ruby", "Sapphire", "Diamond"]'::jsonb, 3, $vpq$General Knowledge$vpq$, 'medium'),
(65, $vpq$Geography$vpq$, $vpq$Astana is the capital of which country?$vpq$, '["Kazakhstan", "Uzbekistan", "Mongolia", "Kyrgyzstan"]'::jsonb, 0, $vpq$World Geography$vpq$, 'medium'),
(66, $vpq$Film & TV$vpq$, $vpq$Which 1993 film features dinosaurs on the island of Isla Nublar?$vpq$, '["The Lost World", "Jurassic Park", "King Kong", "Godzilla"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'easy'),
(67, $vpq$Science & Nature$vpq$, $vpq$Which planet in our solar system is the densest?$vpq$, '["Mercury", "Venus", "Earth", "Neptune"]'::jsonb, 2, $vpq$Science$vpq$, 'medium'),
(68, $vpq$Music$vpq$, $vpq$Which Australian band had a 1985 number one hit with Out of Mind, Out of Sight?$vpq$, '["Icehouse", "INXS", "Mental As Anything", "Models"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(69, $vpq$Science & Nature$vpq$, $vpq$Which animal's name comes from the Greek for river horse?$vpq$, '["Hippopotamus", "Rhinoceros", "Tapir", "Manatee"]'::jsonb, 0, $vpq$Nature & Animals$vpq$, 'medium'),
(70, $vpq$History$vpq$, $vpq$Which general commanded the Australian Corps at the Battle of Hamel in 1918?$vpq$, '["William Birdwood", "John Monash", "Harry Chauvel", "Thomas Blamey"]'::jsonb, 1, $vpq$History$vpq$, 'hard'),
(71, $vpq$Australiana$vpq$, $vpq$Which Australian island territory in the Pacific has the ruins of a convict settlement at Kingston?$vpq$, '["Macquarie Island", "Heard Island", "Norfolk Island", "Lord Howe Island"]'::jsonb, 2, $vpq$Australian Geography$vpq$, 'medium'),
(72, $vpq$History$vpq$, $vpq$Along which famous track did Australians fight the Japanese in Papua in 1942?$vpq$, '["Bataan Track", "Burma Road", "Sandakan Trail", "Kokoda Track"]'::jsonb, 3, $vpq$History$vpq$, 'medium'),
(73, $vpq$Film & TV$vpq$, $vpq$Which film about a young Shakespeare beat Saving Private Ryan to the Best Picture Oscar?$vpq$, '["Shakespeare in Love", "Elizabeth", "The Thin Red Line", "Life Is Beautiful"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(74, $vpq$Film & TV$vpq$, $vpq$Which British actor played the villain Hans Gruber in the 1988 film Die Hard?$vpq$, '["Gary Oldman", "Alan Rickman", "Jeremy Irons", "Ian McKellen"]'::jsonb, 1, $vpq$Movies & TV$vpq$, 'medium'),
(75, $vpq$Science & Nature$vpq$, $vpq$Which fish is also known as the Asian sea bass?$vpq$, '["Snapper", "Whiting", "Barramundi", "Flathead"]'::jsonb, 2, $vpq$Nature & Animals$vpq$, 'medium'),
(76, $vpq$Geography$vpq$, $vpq$Suva is the capital of which Pacific island nation?$vpq$, '["Tonga", "Vanuatu", "Samoa", "Fiji"]'::jsonb, 3, $vpq$World Geography$vpq$, 'medium'),
(77, $vpq$Food & Drink$vpq$, $vpq$Which Spanish rice dish traditionally includes saffron and comes from Valencia?$vpq$, '["Paella", "Risotto", "Jambalaya", "Biryani"]'::jsonb, 0, $vpq$Food & Drink$vpq$, 'easy'),
(78, $vpq$General Knowledge$vpq$, $vpq$What does the ABC stand for in the name of Australia's national public broadcaster?$vpq$, '["Australian Broadcast Company", "Australian Broadcasting Corporation", "Australasian Broadcasting Centre", "Australian Business Channel"]'::jsonb, 1, $vpq$General Knowledge$vpq$, 'easy'),
(79, $vpq$Film & TV$vpq$, $vpq$Which film director made Jaws?$vpq$, '["George Lucas", "James Cameron", "Steven Spielberg", "Ridley Scott"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'easy'),
(80, $vpq$Film & TV$vpq$, $vpq$Which Australian comedian created and played Ja'mie King and Mr G?$vpq$, '["Paul Fenech", "Rove McManus", "Ricky Gervais", "Chris Lilley"]'::jsonb, 3, $vpq$Movies & TV$vpq$, 'medium'),
(81, $vpq$Film & TV$vpq$, $vpq$Which 2010 Christopher Nolan film is set inside shared dreams?$vpq$, '["Inception", "Interstellar", "Memento", "Tenet"]'::jsonb, 0, $vpq$Movies & TV$vpq$, 'medium'),
(82, $vpq$Science & Nature$vpq$, $vpq$Which Australian bird is famous for mimicking sounds such as camera shutters and chainsaws?$vpq$, '["Satin bowerbird", "Superb lyrebird", "Galah", "Willie wagtail"]'::jsonb, 1, $vpq$Nature & Animals$vpq$, 'medium'),
(83, $vpq$General Knowledge$vpq$, $vpq$What is a doona in Australian English?$vpq$, '["A raincoat", "A beach towel", "A duvet", "A hammock"]'::jsonb, 2, $vpq$General Knowledge$vpq$, 'medium'),
(84, $vpq$Music$vpq$, $vpq$Crowded House had a 1986 hit with which song?$vpq$, '["Weather With You", "Four Seasons in One Day", "Better Be Home Soon", "Don''t Dream It''s Over"]'::jsonb, 3, $vpq$Music$vpq$, 'medium'),
(85, $vpq$Science & Nature$vpq$, $vpq$Which element has the chemical symbol Sn?$vpq$, '["Tin", "Silver", "Sodium", "Tungsten"]'::jsonb, 0, $vpq$Science$vpq$, 'medium'),
(86, $vpq$Food & Drink$vpq$, $vpq$Which Greek cheese is made from sheep's milk and stored in brine?$vpq$, '["Brie", "Feta", "Gouda", "Ricotta"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'easy'),
(87, $vpq$History$vpq$, $vpq$Which empire was ruled by Genghis Khan?$vpq$, '["Ottoman Empire", "Persian Empire", "Mongol Empire", "Roman Empire"]'::jsonb, 2, $vpq$History$vpq$, 'easy'),
(88, $vpq$Food & Drink$vpq$, $vpq$The name of which crunchy Italian biscuit means twice cooked?$vpq$, '["Amaretti", "Pizzelle", "Savoiardi", "Biscotti"]'::jsonb, 3, $vpq$Food & Drink$vpq$, 'medium'),
(89, $vpq$Sport$vpq$, $vpq$Ash Barty won which Grand Slam title in 2022?$vpq$, '["Australian Open", "Wimbledon", "French Open", "US Open"]'::jsonb, 0, $vpq$Sport$vpq$, 'easy'),
(90, $vpq$Music$vpq$, $vpq$Which band, led by Michael Hutchence, had the hit Don't Change?$vpq$, '["Midnight Oil", "INXS", "Icehouse", "The Church"]'::jsonb, 1, $vpq$Music$vpq$, 'medium'),
(91, $vpq$Music$vpq$, $vpq$Which 1966 Australian hit by The Easybeats is about the pressure of a working week?$vpq$, '["Hello How Are You", "She''s So Fine", "Friday on My Mind", "Good Times"]'::jsonb, 2, $vpq$Music$vpq$, 'hard'),
(92, $vpq$History$vpq$, $vpq$Who became the first Australian-born Governor-General of Australia, in 1931?$vpq$, '["Lord Gowrie", "Lord Stonehaven", "Ronald Munro Ferguson", "Isaac Isaacs"]'::jsonb, 3, $vpq$History$vpq$, 'hard'),
(93, $vpq$History$vpq$, $vpq$Which Dutch navigator made the first recorded European landing in Australia, in 1606?$vpq$, '["Willem Janszoon", "Abel Tasman", "Dirk Hartog", "Jan Carstenszoon"]'::jsonb, 0, $vpq$History$vpq$, 'hard'),
(94, $vpq$Food & Drink$vpq$, $vpq$Which South Australian wine region is renowned for its Cabernet Sauvignon?$vpq$, '["Clare Valley", "Coonawarra", "McLaren Vale", "Eden Valley"]'::jsonb, 1, $vpq$Food & Drink$vpq$, 'medium'),
(95, $vpq$Food & Drink$vpq$, $vpq$Which native Australian fruit is one of the richest known sources of vitamin C?$vpq$, '["Finger lime", "Davidson plum", "Kakadu plum", "Quandong"]'::jsonb, 2, $vpq$Food & Drink$vpq$, 'hard'),
(96, $vpq$Sport$vpq$, $vpq$Dylan Alcott completed a Golden Slam in 2021 in which sport?$vpq$, '["Wheelchair rugby", "Para swimming", "Wheelchair basketball", "Wheelchair tennis"]'::jsonb, 3, $vpq$Sport$vpq$, 'medium'),
(97, $vpq$Science & Nature$vpq$, $vpq$Australian-born Elizabeth Blackburn won a Nobel Prize for discoveries about which part of chromosomes?$vpq$, '["Telomeres", "Centromeres", "Histones", "Ribosomes"]'::jsonb, 0, $vpq$Science$vpq$, 'hard'),
(98, $vpq$Sport$vpq$, $vpq$Which AFL club is nicknamed the Bombers?$vpq$, '["Hawthorn", "Essendon", "Collingwood", "St Kilda"]'::jsonb, 1, $vpq$Sport$vpq$, 'medium'),
(99, $vpq$Film & TV$vpq$, $vpq$Which animated family lives at 742 Evergreen Terrace?$vpq$, '["The Griffins", "The Flintstones", "The Simpsons", "The Jetsons"]'::jsonb, 2, $vpq$Movies & TV$vpq$, 'easy'),
(100, $vpq$Australiana$vpq$, $vpq$Wineglass Bay is on which Tasmanian peninsula?$vpq$, '["Tasman", "Forestier", "Bruny", "Freycinet"]'::jsonb, 3, $vpq$Australian Geography$vpq$, 'medium');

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
