# id | name | country | lat | lon | lap length m | direction | category
RAW = """
laguna|Laguna Seca|USA|36.5841|-121.7534|3602|ccw|us
roadamerica|Road America|USA|43.7975|-87.9896|6515|cw|us
roadatlanta|Road Atlanta|USA|34.1467|-83.8179|4088|cw|us
limerock|Lime Rock Park|USA|41.9276|-73.3836|2462|cw|us
midohio|Mid-Ohio|USA|40.6890|-82.6363|3634|cw|us
sebring|Sebring|USA|27.4547|-81.3483|6019|cw|us
barber|Barber Motorsports Park|USA|33.5326|-86.6194|3830|cw|us
sonoma|Sonoma Raceway|USA|38.1610|-122.4550|4056|cw|us
portland|Portland International Raceway|USA|45.5970|-122.6950|3166|cw|us
vir|Virginia International Raceway|USA|36.5605|-79.2050|5263|cw|us
thunderhill|Thunderhill|USA|39.5390|-122.3310|4603|ccw|us
willow|Willow Springs|USA|34.8750|-118.2640|4023|cw|us
daytona|Daytona Road Course|USA|29.1852|-81.0705|5730|ccw|us
indyoval|Indianapolis Oval|USA|39.7950|-86.2347|4023|ccw|us
pocono|Pocono Raceway|USA|41.0553|-75.5114|4023|ccw|us
milwaukee|Milwaukee Mile|USA|43.0200|-88.0110|1633|ccw|us
gateway|Gateway|USA|38.6508|-90.1352|2012|ccw|us
iowa|Iowa Speedway|USA|41.6778|-93.0136|1408|ccw|us
texas|Texas Motor Speedway|USA|33.0372|-97.2822|2414|ccw|us
phoenix|Phoenix Raceway|USA|33.3748|-112.3112|1645|ccw|us
michigan|Michigan International Speedway|USA|42.0662|-84.2414|3219|ccw|us
nashville|Nashville Superspeedway|USA|36.0462|-86.4100|2140|ccw|us
talladega|Talladega Superspeedway|USA|33.5668|-86.0664|4281|ccw|us
darlington|Darlington Raceway|USA|34.2953|-79.9055|2198|ccw|us
charlotte|Charlotte Motor Speedway|USA|35.3520|-80.6830|2414|ccw|us
martinsville|Martinsville Speedway|USA|36.6340|-79.8517|847|ccw|us
loudon|New Hampshire Motor Speedway|USA|43.3627|-71.4606|1703|ccw|us
njmp|NJMP Thunderbolt|USA|39.3600|-75.0600|3620|cw|us
summit|Summit Point|USA|39.2350|-77.9760|3219|cw|us
brainerd|Brainerd International Raceway|USA|46.4160|-94.2760|4023|cw|us
gingerman|GingerMan Raceway|USA|42.4040|-86.1360|3444|cw|us
hallett|Hallett|USA|36.2200|-96.5900|2897|ccw|us
utah|Utah Motorsports Campus|USA|40.5810|-112.3790|4909|ccw|us
pacific|Pacific Raceways|USA|47.3200|-122.1440|3621|cw|us
ridge|The Ridge|USA|47.2550|-123.1920|3975|cw|us
mosport|Mosport|Canada|44.0540|-78.6750|3957|cw|us
tremblant|Mont-Tremblant|Canada|46.1880|-74.6100|4260|cw|us
brands|Brands Hatch|UK|51.3569|0.2630|3916|cw|legend
donington|Donington Park|UK|52.8306|-1.3753|4020|cw|legend
oulton|Oulton Park|UK|53.1800|-2.6130|4307|cw|gp
thruxton|Thruxton|UK|51.2080|-1.6050|3792|cw|gp
snetterton|Snetterton|UK|52.4640|0.9460|4778|cw|gp
cadwell|Cadwell Park|UK|53.3100|-0.0590|3476|cw|gp
croft|Croft|UK|54.4550|-1.5550|3420|cw|gp
knockhill|Knockhill|UK|56.1300|-3.5100|2092|cw|gp
castlecombe|Castle Combe|UK|51.4920|-2.2150|2977|cw|gp
goodwood|Goodwood|UK|50.8590|-0.7600|3809|cw|legend
nordschleife|Nordschleife|Germany|50.3560|6.9660|20832|cw|legend
sachsenring|Sachsenring|Germany|50.7910|12.6890|3671|ccw|gp
oschersleben|Oschersleben|Germany|52.0270|11.2790|3696|cw|gp
lausitz|Lausitzring|Germany|51.5330|13.9300|4534|ccw|gp
assen|Assen|Netherlands|52.9610|6.5230|4555|cw|gp
zolder|Zolder|Belgium|50.9900|5.2570|4011|cw|legend
dijon|Dijon-Prenois|France|47.3630|4.8990|3801|cw|legend
bugatti|Le Mans Bugatti|France|47.9500|0.2080|4185|cw|gp
nogaro|Nogaro|France|43.7680|-0.0300|3636|cw|gp
ledenon|Ledenon|France|43.9240|4.5050|3151|ccw|gp
valdevienne|Val de Vienne|France|46.1970|0.6360|3757|cw|gp
charade|Charade|France|45.7470|3.0380|3975|cw|legend
jerez|Jerez|Spain|36.7080|-6.0340|4428|cw|gp
jarama|Jarama|Spain|40.6170|-3.5850|3850|cw|legend
valencia|Valencia Ricardo Tormo|Spain|39.4860|-0.6280|4005|ccw|gp
aragon|Motorland Aragon|Spain|41.0780|-0.2040|5345|ccw|gp
navarra|Navarra|Spain|42.5600|-2.1670|3933|cw|gp
vallelunga|Vallelunga|Italy|42.1570|12.3690|4085|cw|gp
misano|Misano|Italy|43.9620|12.6840|4226|cw|gp
brno|Brno|Czechia|49.2030|16.4440|5403|cw|gp
most|Most|Czechia|50.5190|13.6070|4212|cw|gp
slovakia|Slovakia Ring|Slovakia|48.0540|17.5710|5922|cw|gp
salzburg|Salzburgring|Austria|47.8230|13.1690|4255|cw|gp
poznan|Poznan|Poland|52.4190|16.8000|4083|cw|gp
anderstorp|Anderstorp|Sweden|57.2640|13.6020|4025|cw|legend
moscow|Moscow Raceway|Russia|55.9960|36.2690|3931|cw|gp
phillipisland|Phillip Island|Australia|-38.5040|145.2320|4445|ccw|gp
easterncreek|Sydney Motorsport Park|Australia|-33.8050|150.8700|3930|ccw|gp
sandown|Sandown|Australia|-37.9500|145.1660|3104|ccw|gp
bathurst|Mount Panorama Bathurst|Australia|-33.4480|149.5540|6213|ccw|legend
fuji|Fuji Speedway|Japan|35.3720|138.9270|4563|cw|gp
motegi|Motegi|Japan|36.5320|140.2270|4801|cw|gp
okayama|Okayama (TI Aida)|Japan|34.9150|134.2210|3703|cw|legend
sugo|Sugo|Japan|38.1410|140.7760|3737|cw|gp
tsukuba|Tsukuba|Japan|36.1500|139.9200|2045|cw|gp
buriram|Buriram|Thailand|14.9580|103.0850|4554|cw|gp
buddh|Buddh International Circuit|India|28.3500|77.5330|5125|cw|gp
zhuhai|Zhuhai|China|22.3670|113.5600|4320|cw|gp
mandalika|Mandalika|Indonesia|-8.8950|116.3050|4310|cw|gp
dubai|Dubai Autodrome|UAE|25.0490|55.2390|5390|cw|gp
termas|Termas de Rio Hondo|Argentina|-27.5080|-64.9180|4806|cw|gp
"""
VENUES = []
for line in RAW.strip().splitlines():
    i, n, c, la, lo, L, d, cat = line.split("|")
    VENUES.append(dict(id=i, name=n, country=c, lat=float(la), lon=float(lo), length=int(L), dir=d, cat=cat))
