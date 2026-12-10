# Convierte los listados Crystal (.xls) a productos.csv / precios.csv. Uso: python3 -I scripts/convertir_xls.py salida/ a.xls b.xls ...
import sys, re, csv, pandas as pd
TC = 3.70
MARCAS = {'VOLVO':'Volvo','SCANIA':'Scania','MB':'Mercedes-Benz','MERCEDES':'Mercedes-Benz','MACK':'Mack','KENWORTH':'Kenworth','KW':'Kenworth','FREIGHTLINER':'Freightliner','FL':'Freightliner','INTER':'International','INTERNATIONAL':'International','VW':'Volkswagen','IVECO':'Iveco','HINO':'Hino','ISUZU':'Isuzu','FORD':'Ford','PETERBILT':'Peterbilt','DAF':'DAF','MAN':'MAN','HYUNDAI':'Hyundai'}
UBIC = {'DEL':'delantero','POST':'posterior','AUX':'auxiliar','TRAS':'posterior'}
def analizar(desc):
    t = re.sub(r'\s+', ' ', desc).strip().lstrip('?"'); w = t.split(' ')
    i = next((k for k, x in enumerate(w) if x.upper().strip('.,()') in MARCAS), None)
    parte = ' '.join(w[:i]) if i else ''
    marca = MARCAS[w[i].upper().strip('.,()')] if i is not None else ''
    resto = w[i+1:] if i is not None else w
    ub = next((UBIC[x.upper().strip('.,()')] for x in resto if x.upper().strip('.,()') in UBIC), '')
    modelo = []
    for x in resto:
        if x.upper().strip('.,()') in UBIC: break
        modelo.append(x)
    m = re.search(r'(\d)\s*[°º]', t)
    pos = {'1':'primera','2':'segunda','3':'tercera','4':'cuarta','5':'quinta','6':'sexta'}.get(m.group(1), m.group(1)) if m else ''
    return parte, marca, ' '.join(modelo[:3]), ub, pos
out, files = sys.argv[1], sys.argv[2:]
rows, seen = [], {}
for f in files:
    d = pd.read_excel(f, header=None)
    for _, r in d.iloc[8:].iterrows():
        desc, marca, usd = r[2], r[3], r[9]
        if pd.isna(desc) or pd.isna(marca) or pd.isna(usd): continue
        try: usd = float(usd)
        except ValueError: continue
        cv, cm = str(r[0]).strip(), str(r[1]).strip()
        base = cv if cv and cv != 'nan' else cm
        sku = base if base not in seen else f'{base}-{cm}'
        seen[sku] = 1
        st = r[7]; st = int(st) if not pd.isna(st) else 0
        parte, vmarca, vmodelo, ub, pos = analizar(str(desc))
        comp = ' | '.join(x for x in [f'Vehículo: {vmarca} {vmodelo}'.strip() if vmarca else '', f'Ubicación: {ub}' if ub else '', f'Posición en paquete: {pos}' if pos else ''] if x)
        rows.append(dict(sku=sku, nombre=str(desc).strip().lstrip('?"'), descripcion=f'Marca {str(marca).strip()} | Cód. marca {cm} | Ubic. {r[6] if not pd.isna(r[6]) else '-'}',
                         categoria=parte or str(marca).strip(), compatibilidad=comp, stock=st, activo=1, usd=usd))
with open(out+'productos.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.DictWriter(fh, ['sku','nombre','descripcion','categoria','compatibilidad','stock','activo'], extrasaction='ignore'); w.writeheader(); w.writerows(rows)
with open(out+'precios.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['sku','lista','precio']); [w.writerow([x['sku'],'general',round(x['usd']*TC,2)]) for x in rows]
with open(out+'precios_usd_referencia.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['sku','precio_usd']); [w.writerow([x['sku'],round(x['usd'],2)]) for x in rows]
print(len(rows), 'productos')
