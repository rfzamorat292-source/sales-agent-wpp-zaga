# Convierte los listados Crystal (.xls) a productos.csv / precios.csv. Uso: python3 -I scripts/convertir_xls.py salida/ a.xls b.xls ...
import sys, csv, pandas as pd
TC = 3.70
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
        rows.append(dict(sku=sku, nombre=str(desc).strip(), descripcion=f'Marca {str(marca).strip()} | Cód. marca {cm} | Ubic. {r[6]}',
                         categoria=str(marca).strip(), compatibilidad='', stock=st, activo=1, usd=usd))
with open(out+'productos.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.DictWriter(fh, ['sku','nombre','descripcion','categoria','compatibilidad','stock','activo'], extrasaction='ignore'); w.writeheader(); w.writerows(rows)
with open(out+'precios.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['sku','lista','precio']); [w.writerow([x['sku'],'general',round(x['usd']*TC,2)]) for x in rows]
with open(out+'precios_usd_referencia.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh); w.writerow(['sku','precio_usd']); [w.writerow([x['sku'],round(x['usd'],2)]) for x in rows]
print(len(rows), 'productos')
