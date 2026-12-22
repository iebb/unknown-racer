# Corners with no usable map trace: demolished or street venues, and video-game tracks.
# These are hand-modelled approximations, flagged src="modelled" in the database.
# track | place or game | category | then one corner per line:  name : shape [: dz=metres] [: bank=degrees]
# shape tokens:  s120 = 120 m straight,  R45x90 = right-hander, 45 m radius, 90 degrees
TEXT = """
# Circuit de la Sarthe | Le Mans | legend
Dunlop Curve : R220x62
Dunlop Chicane : L45x48 s18 R42x56
Dunlop Esses : L110x40 s30 R95x52 : dz=-9
Tertre Rouge : R85x76
Mulsanne Straight (L'Hunaudieres) : s1900
First Mulsanne Chicane : R60x44 s40 L62x78 s35 R75x36
Second Mulsanne Chicane : L60x42 s40 R62x78 s35 L75x38
Mulsanne Kink : R650x18
Mulsanne Corner : R150x18 s30 R34x92
Indianapolis : R210x32 s50 L48x88 : bank=6
Arnage : R24x94
Porsche Curves : R170x58 s30 L150x52 s20 L190x30 s20 R140x42 s20 L230x24
Maison Blanche : L320x20 s60 R300x22
Ford Chicane : L48x46 s20 R40x50 s60 L36x62 s16 R32x66
# Old Spa-Francorchamps 1939-78 | Belgium | legend
Old Burnenville : R260x95 : dz=-14
Masta Straight : s1400
Masta Kink : L300x28 s40 R300x28
Old Stavelot : R230x98 : bank=5
La Carriere : R380x30 s60 L420x18
Holowell : L320x22 s50 R340x24
Clubhouse Bend : L30x60 s25 R28x70
# Monza Sopraelevata | Italy | legend
Sopraelevata Nord : R310x180 : bank=33
Sopraelevata Sud : R310x178 : bank=33
Vedano : R90x92
# Hockenheimring 1970-2001 | Germany | legend
Old Hockenheim First Straight : s1300
Clark Chicane : R40x52 s20 L42x58 s16 R70x20
Ostkurve : R260x118
Ostkurve Chicane : L34x60 s20 R34x72
Senna Chicane : R38x56 s24 L40x52
Agip Kurve : L70x72
# Osterreichring | Austria | legend
Vost-Hugel Kurve : R170x74 : dz=12
Hella-Licht Schikane : L40x50 s18 R42x58 : dz=6
Flatschach : s820
Dr. Tiroch Kurve : R260x46
Boschkurve : R155x176 : dz=-12
Texaco Schikane : L110x66 s60 R120x58
Rindtkurve (Old) : R140x112
# AVUS | Germany | legend
AVUS Nordkurve : L92x180 : bank=43
AVUS Sudkehre : L32x180
AVUS Straight : s2000
# Reims-Gueux | France | legend
Virage de Gueux : R120x68
Virage de Muizon : R42x112
La Garenne : L420x20
Thillois : R26x118
Reims Main Straight : s1700
# Rouen-Les-Essarts | France | legend
Six Freres : R240x36 s40 L260x40 : dz=-14
Virage de la Scierie : R55x82
Nouveau Monde : R22x168 : dz=5
Virage Sanson : L120x46 s40 R110x50 : dz=12
Beauval : R70x88
L'Etoile : R48x96
# Montjuic | Spain | legend
El Angulo de Miramar : L16x172
Rasante : L210x26 : dz=6
Rosaleda : R28x158 : dz=-6
Font del Gat : L95x48 s30 R70x62 : dz=-10
Teatre Griec : R40x82
Vias : L48x88
Guardia Urbana : R52x78
Sant Jordi : L160x66
# Riverside | USA | us
Riverside Esses : L120x36 s20 R115x40 s20 L110x38 s20 R125x36
Riverside Turn 6 : R46x142 : dz=9
Riverside Turn 7 : L38x86 : dz=-8
Riverside Back Straight : s1500
Riverside Turn 9 : R135x176 : bank=9
# Ontario Motor Speedway | USA | us
Ontario Oval Turn 1 : L256x90 : bank=9
Ontario Oval Turn 3 : L256x90 : bank=9
# Bridgehampton | USA | us
Millstone Turn : R190x62 : dz=-13
Echo Valley : L85x92
Bridgehampton Arents : R70x110
# Long Beach | USA | us
Long Beach Turn 1 : L28x94
Fountain Complex : R24x80 s12 L20x96 s30 L22x82
Pine Avenue : R20x90
Seaside Way : s520
Long Beach Turn 8 : R19x88
Aquarium Hairpin : R9x178
Shoreline Drive : s1000
Original Queen's Hairpin : R14x182
# Detroit Belle Isle | USA | us
Belle Isle Turn 3 : L40x96
Belle Isle Turn 7 : R38x104
Belle Isle Casino Complex : L30x70 s20 R34x84 s25 L36x66
# Detroit Street Circuit | USA | us
Atwater Tunnel : s420
Detroit Turn 3 Hairpin : L11x176
Beaubien : R17x90
Chrysler Drive : L18x92
Jefferson Avenue Hairpin : R12x180
# Cleveland Burke Lakefront | USA | us
Cleveland Turn 1 : R34x138
Cleveland Turn 3 : L95x62 s30 R80x70
Runway Sweeper : R210x60
# Toronto Exhibition Place | Canada | us
Princes' Gates : R34x88
Lake Shore Boulevard : s880
Toronto Turn 3 : R18x112
Toronto Turn 5 : L45x86
Toronto Turn 8 : R15x92
Toronto Turn 9-10-11 : L24x72 s25 R24x86 s40 R30x74
# St. Petersburg | USA | us
St. Pete Turn 1 : R26x108
St. Pete Turn 4 : R30x88
Dali Corner : L32x92
St. Pete Turn 10 : R24x90
St. Pete Turn 13-14 : R22x98 s60 R20x82 s18 L30x74
# Surfers Paradise | Australia | us
Surfers Front Chicane : L32x54 s14 R30x70 s14 L36x46
Surfers Beach Hairpin : R12x178
Surfers Esplanade Chicane : R34x52 s16 L32x68 s16 R38x40
# Meadowlands | USA | us
Meadowlands Turn 2 : L30x98
Meadowlands Chicane : R22x64 s15 L22x70
# Miami Bayfront Park | USA | us
Bayfront Hairpin : L12x176
Biscayne Boulevard : s640
# Miami Tamiami Park | USA | us
Tamiami Sweeper : R90x104
# Houston Street Circuit | USA | us
Houston Light-Rail Kink : L200x24
# Baltimore Street Circuit | USA | us
Baltimore Pratt Street : s760
Baltimore Turn 1 : R20x92
Inner Harbor Hairpin : R13x166
# Nashville Street Circuit | USA | us
Korean Veterans Bridge : s900
Nashville Turn 9 : R17x94
Nashville Turn 11 : L15x98
# Caesars Palace | USA | us
Caesars Infield Finger 1 : L34x178
Caesars Infield Finger 2 : R32x176
Caesars Last Left : L40x92
# San Jose Street Circuit | USA | us
San Jose Hairpin : R11x178
San Jose Tracks : s600
# Denver Pepsi Center | USA | us
Pepsi Center Esses : L55x54 s18 R52x62
# Trois-Rivieres | Canada | us
Porte Duplessis : R17x92
Trois-Rivieres Hairpin : L13x170
# Fair Park Dallas | USA | us
Dallas Turn 1 : L24x92
Dallas Hairpin : R14x172
# Trenton Speedway | USA | us
Trenton Dogleg : R240x22 : bank=3
Trenton Turn 1 : L170x92 : bank=10
# Langhorne Speedway | USA | us
Puke Hollow : L230x110 : dz=-5
Langhorne Circle : L255x150
# Adelaide Street Circuit | Australia | legend
Senna Chicane Adelaide : L45x44 s20 R42x58 s20 L60x34
Wakefield Corner : R17x92
East Terrace : L18x90 s60 R18x90 s60 L19x88
Brabham Straight : s900
Adelaide Hairpin : R14x172
Racecourse Bend : L120x72
# Macau Guia Circuit | Macau | gp
Reservoir Kink : R340x24
Mandarin Bend : R260x40
Lisboa : R17x96
San Francisco Hill : R35x64 s40 L30x58 : dz=12
Maternity Bend : R40x92
Solitude Esses : L42x48 s14 R40x56 s14 L38x52 s14 R44x46
Faraway Hill : R28x108 : dz=-6
Moorish Hill : L45x58 s20 R42x70 : dz=-10
Melco Hairpin : R8x182 : dz=-3
Fisherman's Bend : R95x72
R Bend : R52x104
# Pau | France | gp
Virage de la Gare : R12x172 : dz=2
Pont Oscar : L30x70 : dz=6
Parc Beaumont : R40x68 s30 L36x74
Virage Foch : L16x92
Pau Buisson : R18x176
# Isle of Man Mountain Course | Isle of Man | legend
Bray Hill : R420x16 : dz=-26
Quarter Bridge : R16x112
Braddan Bridge : L28x72 s20 R26x78
Ballagarey : R170x52
Ballaugh Bridge : L45x34 s15 R40x42 : dz=2
Parliament Square : R16x90 s50 L20x64
Ramsey Hairpin : L10x174 : dz=5
Gooseneck : R14x118 : dz=7
Sulby Straight : s1600
Creg-ny-Baa : R38x80 : dz=-6
Governor's Bridge : R7x172 : dz=-3
# Targa Florio | Sicily | legend
Cerda Esses : R30x70 s25 L28x82 s25 R35x64 : dz=9
Collesano : L20x150 : dz=-7
Buonfornello Straight : s2000
Campofelice Hairpin : R15x168 : dz=-8
# Pescara | Italy | legend
Spoltore Hairpins : L18x160 s70 R18x162 : dz=14
Montesilvano Straight : s2000
# Bremgarten | Switzerland | legend
Wohlenstrasse : R110x92
Forsthaus : R62x86
Eymatt : L140x54 s30 R130x60
Glasbrunnen : R180x50 s30 L190x46
# Nurburgring Sudschleife | Germany | legend
Mullenbach : R44x152 : dz=-6
Bränkekopf : L90x72 : dz=-8
# Brooklands | UK | legend
Members' Banking : L300x160 : bank=30
Byfleet Banking : L400x130 : bank=24
Railway Straight : s850
# Aintree | UK | legend
Melling Crossing : L160x42 s30 R155x46
Tatts Corner : R40x112
Bechers Bend : L50x88
# Crystal Palace | UK | legend
Ramp Bend : R35x84 : dz=4
The Glade : R260x38
# Old Silverstone | UK | legend
Old Bridge Corner : R260x62 : dz=-6
Old Stowe : R190x104
Old Abbey : L360x36
# Old Kyalami 1967-88 | South Africa | legend
Old Crowthorne : R78x102 : dz=-8
Old Barbeque Bend : R230x56
Old Jukskei Sweep : L280x44
Old Leeukop : R44x116
Old Clubhouse : L60x88
# East London | South Africa | legend
Potter's Pass : R260x36
Cocobana Corner : R62x98
Beach Straight : s1100
# Interlagos 1940-89 | Brazil | legend
Old Interlagos Curva Um : L270x78 : bank=6
Curva do Sargento : R60x110
# Jacarepagua | Brazil | legend
Curva Sul Jacarepagua : L90x130
# Anderstorp Flight Straight | Sweden | legend
Flight Straight : s1100
# Nivelles-Baulers | Belgium | legend
Nivelles Big Loop : R70x168
# Phoenix Street Circuit | USA | us
Phoenix Jefferson Corner : R16x90
# Boavista | Portugal | legend
Boavista Circunvalacao : L45x86
Boavista Castelo do Queijo : R24x122
# Monsanto Park | Portugal | legend
Monsanto Chalet : R22x140 : dz=-4
# Ahvenisto | Finland | legend
Ahvenisto Pappila : R40x116 : dz=7
# Pikes Peak | USA | legend
Pikes Peak Devil's Playground : R13x170 : dz=9
Pikes Peak The W's : L12x172 s80 R12x172 s80 L12x170 : dz=24
# Stelvio Pass | Italy | legend
Stelvio Tornante : L9x178 : dz=5
# Trial Mountain | Gran Turismo | game
Trial Mountain Opening Left : L120x58 : dz=6
Trial Mountain Tunnel Sweeper : R140x86 : dz=8
Trial Mountain Rock Hairpin : L38x142 : dz=-4
Trial Mountain Final Chicane : R34x62 s22 L32x72
Trial Mountain Back Straight : s780
# Deep Forest Raceway | Gran Turismo | game
Deep Forest Turn 1 : R95x74 : dz=-7
Deep Forest Hairpin : L34x158
Deep Forest Tunnel Curve : R170x82
Deep Forest Cliff S : L70x64 s30 R66x72 : dz=8
# Grand Valley Speedway | Gran Turismo | game
Grand Valley Turn 1 : R70x118 : dz=-5
Grand Valley Bridge : s620
Grand Valley Lakeside Hairpin : L30x164
Grand Valley Final Hairpin : R26x172
Grand Valley Tunnel Bend : L150x70
# High Speed Ring | Gran Turismo | game
High Speed Ring Bank 1 : R230x122 : bank=16
High Speed Ring S : L190x54 s60 R190x58 : bank=8
High Speed Ring Last Bank : R260x116 : bank=16
# Special Stage Route 5 | Gran Turismo | game
SSR5 Overpass Sweeper : R160x92
SSR5 Wall Kink : L240x32
SSR5 Final Hairpin : R32x166
SSR5 Tunnel Straight : s900
# Special Stage Route 11 | Gran Turismo | game
SSR11 Harbour Esses : L38x72 s25 R36x80 s25 L42x64
SSR11 Hairpin : R16x174
# Autumn Ring | Gran Turismo | game
Autumn Ring Spiral : R44x210 : dz=-6
Autumn Ring Carousel : L60x188
Autumn Ring Chicane : R32x58 s18 L30x66
# Apricot Hill | Gran Turismo | game
Apricot Hill Crest : R110x88 : dz=9
Apricot Hill Chicane : L38x62 s20 R36x68
Apricot Hill Last Sweeper : R180x104
# Midfield Raceway | Gran Turismo | game
Midfield Tunnel Turn : L85x122 : dz=-6
Midfield Loop : R56x176
Midfield Main Straight : s820
# Red Rock Valley Speedway | Gran Turismo | game
Red Rock Bank : L220x134 : bank=20
Red Rock Drop : R120x64 : dz=-11
# Dragon Trail Seaside | Gran Turismo | game
Chicane of Death : R70x34 s24 L64x46 s18 R90x22
Dragon Trail Hilltop Hairpin : L22x164 : dz=5
Dragon Trail Seaside Sweeper : R150x74
# Sardegna Road Track | Gran Turismo | game
Sardegna Quarry Hairpin : R20x162 : dz=6
Sardegna Fast S : L140x42 s40 R135x48 : dz=-8
# Lago Maggiore | Gran Turismo | game
Maggiore Terrace Hairpins : L18x168 s90 R18x166 : dz=15
Maggiore Lake Bend : R130x82
# Tokyo Expressway | Gran Turismo | game
Tokyo Expressway Loop Ramp : L40x196 : dz=6
Tokyo Expressway Straight : s1300
Tokyo Expressway Wall S : R150x34 s40 L150x36
# Blue Moon Bay Speedway | Gran Turismo | game
Blue Moon Bay Turn 1 : L250x120 : bank=14
Blue Moon Bay Tri-Oval : L420x46 : bank=8
# Cape Ring | Gran Turismo | game
Cape Ring Corkscrew Loop : R52x270 : dz=9
Cape Ring Jump : L220x20 : dz=5
# Complex String | Gran Turismo | game
Complex String Hairpin Stack : L14x178 s60 R14x178 s60 L14x178
Complex String Omega : R30x70 s10 L34x200 s10 R30x68
# Eiger Nordwand | Gran Turismo | game
Eiger Switchback : R12x176 : dz=7
Eiger Tunnel Drop : L46x88 : dz=-9
# Maple Valley | Forza Motorsport | game
Maple Valley Barn Hairpin : R28x154 : dz=4
Maple Valley Covered Climb : L90x68 : dz=10
Maple Valley Long Left : L175x112
Maple Valley River Straight : s720
# Fujimi Kaido | Forza Motorsport | game
Fujimi Kaido Stacked Hairpins : L13x176 s70 R13x174 s70 L13x176 : dz=20
Fujimi Kaido Tunnel Sweep : R110x78
Fujimi Kaido Bridge S : L60x58 s50 R58x62
# Sunset Peninsula | Forza Motorsport | game
Sunset Peninsula Bank : L210x118 : bank=18
Sunset Peninsula Infield : R40x128
# Bernese Alps | Forza Motorsport | game
Bernese Dam Hairpin : R24x168 : dz=6
Bernese Village S : L44x66 s30 R46x74 : dz=-7
# Rio de Janeiro | Forza Motorsport | game
Rio Beachfront Sweep : R200x62
Rio Favela Plunge : L38x96 : dz=-12
# Prague | Forza Motorsport | game
Prague Old Town Square : R22x104 s30 L24x92
Charles Bridge Blast : s520
# Seaside Route 765 | Ridge Racer | game
Ridge City Tunnel Right : R120x84 : dz=7
Seaside Route 765 Drift Hairpin : L36x172
Ridge City Beach Straight : s760
Ridge City Waterfall S : R90x72 s30 L85x80 : dz=-9
# Greenpeak Highlands | Ridge Racer | game
Greenpeak Summit Drift : L58x148 : dz=6
Greenpeak Downhill : R130x66 : dz=-13
# Downtown Rave City | Ridge Racer | game
Rave City Ramp : R66x128
Rave City Neon Double : L48x88 s40 L44x92
# Three Seven Speedway | Daytona USA | game
Three Seven Turn 1 : L170x96 : bank=22
Sonic Cliff Turn : L85x148 : bank=12
Three Seven Tri-Oval : L300x60 : bank=14
# Dinosaur Canyon | Daytona USA | game
Dinosaur Fossil Bend : R62x132 : dz=-8
Dinosaur Canyon Bridge S : L110x54 s40 R105x60
# Seaside Street Galaxy | Daytona USA | game
Sailing Ship Hairpin : L30x174
Galaxy Bridge : s680
# Virtua Racing | Virtua Racing | game
Big Forest First Bank : L190x108 : bank=12
Bay Bridge Climb : R140x58 : dz=10
Acropolis Hairpin : L15x178
# Scud Race | Sega | game
Dolphin Tunnel Curve : R150x92 : dz=-8
Twilight Airport Hairpin : L34x160
# Sega Rally | Sega Rally | game
Desert Long Easy Right : R180x98
Forest Hairpin Left : L22x170
Mountain Village Ninety : R20x92 : dz=-3
Lakeside Medium Right Maybe : R60x82
# OutRun | OutRun | game
Coconut Beach Sweeper : L240x72
Cloudy Highland Rollers : R200x40 s60 L190x44 : dz=10
Devil's Canyon : L110x86 s40 R120x78
# Royal Raceway | Mario Kart | game
Royal Raceway First Bend : L100x128
Peach's Lakeside Hairpin : R42x168
Royal Raceway Jump Straight : s480
# Rainbow Road | Mario Kart | game
Rainbow Road Star Spiral : R80x320 : dz=16 : bank=14
Rainbow Road Big Drop : L200x32 : dz=-28
Rainbow Road Zigzag : L40x70 s30 R40x84 s30 L40x70
# Bowser's Castle | Mario Kart | game
Bowser's Lava Corner : R14x90 s30 L14x90
Thwomp Corridor : s300
# Mario Kart Classics | Mario Kart | game
Baby Park Hairpin : L38x180 : bank=6
Wario Stadium Switchback : R20x176 s40 L20x176
Yoshi Valley Spiral : L30x230 : dz=8
Toad's Turnpike Figure Bend : R150x140
Choco Mountain Canyon : L55x112 : dz=-5
# Mute City | F-Zero | game
Mute City First Ninety : R90x92
Mute City Jump Bend : L70x118
# Big Blue | F-Zero | game
Big Blue Long Curve : R210x110
Big Blue S : L90x60 s40 R90x66
# F-Zero Legends | F-Zero | game
Port Town Aero Dive Loop : L65x186 : bank=16
Fire Field Labyrinth : R30x92 s50 L30x92 s50 R30x92
Sand Ocean Pipe : L160x70
White Land Double Hairpin : R34x174 s60 L34x172
# Wipeout | WipEout | game
Altima VII Plunge : L120x62 : dz=-24
Karbonis V Chicane : R46x64 s20 L44x70
Silverstream Tunnel : R170x104 : dz=-10
Vineta K Shoreline : L190x84
Terramax Hairpin : R30x178 : bank=20
Gare d'Europa Metro S : L58x76 s30 R56x80 : dz=-7
Arridos IV Bank : L95x142 : bank=22
# Akina (Mount Haruna) | Initial D | game
Akina Five Consecutive Hairpins : R11x172 s55 L11x174 s50 R11x174 s50 L11x172 s50 R12x168 : dz=-24
Akina Gutter Run Corner : L28x118 : dz=-5
Akina Skating Rink Straight : s480
# Usui Pass | Initial D | game
Usui C-121 : L46x122 : dz=-4
Usui Megane Bridge : R24x146
# Irohazaka, Myogi, Akagi | Initial D | game
Irohazaka Jump Hairpin : L10x178 : dz=-8
Myogi Nakanotake Drop : R52x96 : dz=-9
Akagi Downhill Hairpin : R12x172 : dz=-6
# Need for Speed | Need for Speed | game
Alpine Tunnel Sweep : L190x78 : dz=-9
Rusty Springs Bank : L160x150 : bank=14
Aquatica Glass Tunnel : R140x100
Lost Canyons Drop : R95x72 : dz=-16
Monolithic Studios Gate : L26x94 s40 R26x94
Mystic Peaks Hairpin : R18x168 : dz=8
# Burnout | Burnout | game
Silver Lake Cliff Sweeper : R230x86 : dz=-9
Crystal Summit Ice Hairpin : L30x156 : dz=-7
White Mountain Tunnel S : R120x52 s40 L120x56
# TOCA and GRID | GRID | game
Okutama Hairpin Climb : R20x166 : dz=6
Okutama Sprint Esses : L55x58 s20 R52x64 s20 L60x50
# TrackMania | TrackMania | game
Stadium A01 Wall Bank : L60x178 : bank=35
Stadium Speed Fish : R130x44 s20 L130x48
# Hot Wheels Unleashed | Hot Wheels | game
Hot Wheels Orange Loop Bank : R45x180 : bank=38
# Breakfast Table | Micro Machines | game
Breakfast Table Chicane : L18x72 s12 R18x78
# Golden Gate Park | Cruis'n USA | game
Cruis'n Golden Gate : s1100
# Alcatraz | San Francisco Rush | game
Rush Alcatraz Leap : R70x84 : dz=-10
# Venice Canals | Hydro Thunder | game
Hydro Thunder Canal : L85x98
# Fuji Speedway (arcade) | Pole Position | game
Pole Position Fuji Bend : R120x132
# Super Monaco | Super Monaco GP | game
Super Monaco Hairpin : L14x176
# Rollcage | Rollcage | game
Rollcage Ceiling Turn : R75x160 : bank=28
# Airport and Dry Docks | Split/Second | game
Split/Second Airport Runway : s1200
Split/Second Dry Docks : L40x104 s40 R42x98
# Casa Cristo and Thunderhead | Speed Racer | game
Casa Cristo Climb : L22x174 s60 R22x174 : dz=18
Thunderhead Speedway Bank : R110x190 : bank=30
# Piston Cup | Cars | game
Piston Cup Turn 3 : L200x178 : bank=24
Radiator Springs Willy's Butte : L48x186
Porto Corsa Casino Hairpin : R13x170 : dz=-4
"""
