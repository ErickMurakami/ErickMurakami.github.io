#!/usr/bin/env python3
"""Rebuild editable multitenancy diagrams and final PNG exports using ImageMagick/librsvg.
Requires Python 3 and ImageMagick with its RSVG delegate. No network or credentials.
"""
from pathlib import Path
from html import escape
import subprocess

ROOT = Path(__file__).resolve().parents[1]
ARTICLE = ROOT / 'public/articles/schema-per-tenant'
CAROUSEL = ROOT / 'assets/linkedin/shared-schema-vs-schema-per-tenant'
# Shared with the portfolio's charcoal/slate chapter surfaces.
DARK='#0d0f14'; CARD='#191d30'; WHITE='#fff6e5'; MUTED='#bcbcca'; BLUE='#8daaff'; LINE='#454c63'
PANEL='#11151e'; TENANT_ROW='#26375b'; TENANT_BORDER='#5272b8'

class SVG:
    def __init__(self,w,h,title,desc):
        self.w=w; self.h=h
        self.fg=WHITE; self.bg=DARK
        self.card=CARD; self.muted=MUTED
        self.blue=BLUE; self.stroke=LINE
        self.parts=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-labelledby="title desc"><title id="title">{escape(title)}</title><desc id="desc">{escape(desc)}</desc>', f'<rect width="{w}" height="{h}" rx="8" fill="{self.bg}"/>']
    def rect(self,x,y,w,h,fill=None,stroke=None,r=8):
        self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill or self.card}" stroke="{stroke or self.stroke}"/>')
    def line(self,x1,y1,x2,y2,color=None):
        self.parts.append(f'<path d="M{x1} {y1} L{x2} {y2}" stroke="{color or self.stroke}" stroke-width="2"/>')
    def text(self,x,y,lines,size=30,color=None,weight=400,leading=1.35,mono=False):
        if isinstance(lines,str): lines=[lines]
        font='Liberation Mono, monospace' if mono else 'Liberation Sans, Arial, sans-serif'
        for i,line in enumerate(lines):
            self.parts.append(f'<text x="{x}" y="{y+i*size*leading}" fill="{color or self.fg}" font-family="{font}" font-size="{size}" font-weight="{weight}">{escape(line)}</text>')
    def arrow(self,x,y,length=40):
        self.parts.append(f'<path d="M{x} {y} v{length} m-7 -8 l7 8 7 -8" fill="none" stroke="{self.blue}" stroke-width="3" stroke-linecap="round"/>')
    def save(self,path,png=False):
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(''.join(self.parts)+'</svg>')
        if png:
            subprocess.run(['magick','-background',DARK,str(path),'-alpha','remove','-alpha','off','-depth','8','-strip','-define','png:color-type=2','-define','png:compression-level=9',str(path.with_suffix('.png'))],check=True)
    def brand(self,label='ENGINEERING NOTES',page=None):
        self.text(64,85,'EM',42,weight=700)
        self.text(126,85,'.',42,color=self.blue,weight=700)
        self.text(180,80,label,21,color=self.muted,weight=600)
        self.line(64,115,self.w-64,115)
        if page:
            self.line(64,self.h-100,self.w-64,self.h-100)
            self.text(64,self.h-53,'ERICK MURAKAMI  /  MULTITENANCY',20,color=self.muted)
            self.text(self.w-132,self.h-53,f'{page:02d} / 05',20,color=self.muted)

# Reusable database tables: blue/neutral bands identify rows by their text and colour.
def table(s,x,y,w,rows=4,title='customers',small=False):
    s.rect(x,y,w,74+rows*44)
    s.text(x+20,y+43,title,27 if not small else 24,weight=600)
    for i in range(rows):
        yy=y+74+i*44
        tenant='tenant_a' if i%2==0 else 'tenant_b'
        s.rect(x+12,yy-7,w-24,36,fill=(TENANT_ROW if i%2==0 else PANEL),stroke=(TENANT_BORDER if i%2==0 else s.stroke),r=3)
        s.text(x+24,yy+18,f'{i+1}    {tenant}',22,color=WHITE if i%2==0 else s.fg,mono=True)

def schema(s,x,y,w,label,lines=('customers','orders','invoices'),fontsize=27):
    s.rect(x,y,w,80+len(lines)*44)
    s.text(x+22,y+44,label,fontsize,color=s.blue,weight=600,mono=True)
    s.line(x+20,y+65,x+w-20,y+65)
    s.text(x+22,y+105,list(lines),fontsize,leading=1.63,mono=True)

# ARTICLE 1: single tenant table vs two actual namespaces.
s=SVG(900,690,'Database organisation','Shared customers rows use tenant_id; schema-per-tenant separates customers tables into tenant_a and tenant_b.')
s.text(40,58,'Same application. Different data boundaries.',32,weight=600)
s.text(40,115,'Shared Schema',28,color=s.blue,weight=600)
s.text(485,115,'Schema-per-Tenant',28,color=s.blue,weight=600)
s.text(40,157,'public',24,mono=True,color=s.muted)
table(s,40,177,360,4,'customers')
s.text(60,482,'id     tenant_id',23,mono=True,color=s.muted)
schema(s,485,155,375,'tenant_a',('customers',))
schema(s,485,345,375,'tenant_b',('customers',))
s.text(40,590,['Shared tables, scoped rows.','Separate namespaces, shared database.'],27,leading=1.5)
s.save(ARTICLE/'architecture-comparison.svg')

# ARTICLE 2: one selected context, not fanout.
s=SVG(900,840,'Tenant request routing','A request is validated, its tenant claim resolved, and Hibernate executes in one selected tenant schema. This example selects tenant_a.')
s.text(40,58,'One request selects one tenant schema',32,weight=600)
s.rect(80,96,740,84,fill=PANEL)
s.text(106,128,'POST /auth/login → public.app_users',26,weight=600)
s.text(106,162,'Signed JWT carries the tenant claim',25,color=s.muted)
s.arrow(450,184,18)
steps=[('HTTP request','Bearer JWT → GET /customers'),('JWT validation','Signature, issuer and expiry'),('Tenant resolution','JwtTenantResolver → tenant_a'),('Hibernate ORM','Tenant-agnostic JPQL'),('Selected schema','tenant_a.customers')]
for i,(title,detail) in enumerate(steps):
    y=210+i*112
    s.rect(80,y,740,86)
    s.text(106,y+33,title,28,weight=600,color=s.blue if i in (2,4) else s.fg)
    s.text(106,y+67,detail,25,mono=i in (2,4))
    if i<4:s.arrow(450,y+90,17)
s.text(80,801,'Correct context selection is an isolation responsibility.',25,color=s.muted)
s.save(ARTICLE/'tenant-routing.svg')

# ARTICLE 3: side-by-side workflow.
s=SVG(900,760,'Tenant-specific logical export','Shared tables require tenant row selection and relationship handling; a tenant schema can be targeted by pg_dump. Dependencies still require review.')
s.text(40,58,'Exporting one organisation’s business data',32,weight=600)
s.text(40,122,'Shared Schema',29,color=s.blue,weight=600)
s.text(485,122,'Schema-per-Tenant',29,color=s.blue,weight=600)
left=[('Shared tables',['customers / orders / invoices']),('Select tenant rows',['One tenant across all tables']),('Preserve relationships',['Use a consistent snapshot']),('Tenant export',['Review shared/global records'])]
right=[('tenant_a schema',['Separate business tables']),('pg_dump -n tenant_a',['Select schema objects']),('Logical schema archive',['Custom format: -Fc']),('Restore preparation',['Review roles and dependencies'])]
for x,items in ((40,left),(485,right)):
    for i,(title,detail) in enumerate(items):
        y=153+i*132
        s.rect(x,y,375,100)
        s.text(x+18,y+36,title,25,weight=600)
        s.text(x+18,y+75,detail,21,color=s.muted)
        if i<3:s.arrow(x+187,y+105,20)
s.text(40,724,'External dependencies and files need separate handling.',25,color=s.muted)
s.save(ARTICLE/'tenant-data-export.svg')

# ARTICLE 4: matched factors prevent winner framing.
s=SVG(900,1010,'Architecture decision framework','Compare onboarding, exports, migrations, reporting and isolation responsibilities. Neither strategy is a universal winner.')
s.text(40,58,'Choose around operating requirements',32,weight=600)
s.text(40,110,'Decision factor',25,color=s.muted)
s.text(335,110,'Shared Schema',25,color=s.blue,weight=600)
s.text(620,110,'Schema-per-Tenant',25,color=s.blue,weight=600)
items=[('Onboarding',['Create tenant records'],['Provision schema','and tables']),('Tenant exports',['Select related rows'],['Target schema objects','Review dependencies']),('Migrations',['One set of tables'],['Coordinate versions','across schemas']),('Reporting',['Shared tables simplify','cross-tenant queries'],['Combine data across','tenant namespaces']),('Isolation',['Enforce correct rows','RLS can help'],['Enforce correct context','Check database grants'])]
for i,(label,a,b) in enumerate(items):
    y=145+i*153
    s.line(40,y,860,y)
    s.text(40,y+50,label,26,weight=600)
    s.text(335,y+50,a,24,leading=1.6)
    s.text(620,y+50,b,24,leading=1.6)
s.text(40,960,'Separate schemas still share database infrastructure.',26,color=s.muted)
s.save(ARTICLE/'decision-framework.svg')

# LINKEDIN 01
s=SVG(1080,1350,'Shared Schema vs. Schema-per-Tenant','Choosing the right multitenancy strategy. A visual comparison of shared rows and tenant namespaces.')
s.brand(page=1)
s.text(64,212,['Shared Schema','vs.','Schema-per-Tenant'],64,weight=600,leading=1.13)
s.text(64,482,['Choosing the right','multitenancy strategy'],36,color=s.muted,leading=1.3)
s.text(64,620,'SHARED TABLES',23,color=s.blue,weight=600)
s.text(570,620,'SEPARATE SCHEMAS',23,color=s.blue,weight=600)
table(s,64,656,430,4,'public.customers')
schema(s,570,656,446,'tenant_a',('customers',))
schema(s,570,852,446,'tenant_b',('customers',))
s.text(64,1135,'The boundary changes.',35,weight=600)
s.text(64,1180,'The operational responsibilities change with it.',29,color=s.muted)
s.save(CAROUSEL/'01-cover.svg',True)

# LINKEDIN 02
s=SVG(1080,1350,'Shared Schema','Multiple tenants share tables. SQL scopes rows by tenant_id, or correctly configured RLS enforces row visibility.')
s.brand(page=2)
s.text(64,218,'Shared Schema',64,weight=600)
s.text(64,280,'One set of tables. Multiple tenants.',34,color=s.muted)
table(s,64,325,952,4,'public.customers  •  id / tenant_id')
s.rect(64,625,952,168,fill=PANEL)
s.text(88,672,['SELECT id, name','FROM customers','WHERE tenant_id = :tenantId;'],31,mono=True,leading=1.4)
s.text(64,863,'WHY CHOOSE IT',22,color=s.blue,weight=600)
s.text(64,917,['Simpler onboarding','Centralised migrations','Easier cross-tenant reporting'],34,leading=1.55)
s.line(64,1062,1016,1062)
s.text(64,1108,'THE TRADE-OFF',22,color=s.blue,weight=600)
s.text(64,1154,['Enforce correct row-level isolation.','RLS can enforce visibility in PostgreSQL.'],30,leading=1.35)
s.save(CAROUSEL/'02-shared-schema.svg',True)

# LINKEDIN 03
s=SVG(1080,1350,'Schema-per-Tenant','Separate schemas hold business tables for each tenant. Structural separation comes with additional provisioning and migrations.')
s.brand(page=3)
s.text(64,218,'Schema-per-Tenant',61,weight=600)
s.text(64,280,'Separate namespaces. Shared database.',33,color=s.muted)
schema(s,64,340,452,'tenant_a',('customers','orders*','invoices*'),30)
schema(s,564,340,452,'tenant_b',('customers','orders*','invoices*'),30)
s.text(64,610,'* Orders and invoices are conceptual examples.',24,color=s.muted)
s.text(64,706,'WHY CHOOSE IT',22,color=s.blue,weight=600)
s.text(64,766,['Structural separation','Tenant-specific data operations','Schema-level logical exports'],34,leading=1.6)
s.line(64,937,1016,937)
s.text(64,992,'THE TRADE-OFF',22,color=s.blue,weight=600)
s.text(64,1048,['More provisioning and migration overhead.','Separate schemas do not automatically','enforce database access control.'],30,leading=1.5)
s.save(CAROUSEL/'03-schema-per-tenant.svg',True)

# LINKEDIN 04 - dominant operational comparison
s=SVG(1080,1350,'What if one tenant needs a data export?','Shared tables need tenant-specific row extraction. pg_dump can select one tenant schema, but shared dependencies and external data need separate handling.')
s.brand(page=4)
s.text(64,211,['What if one tenant','needs a data export?'],58,weight=600,leading=1.15)
s.text(64,382,'SHARED SCHEMA',23,color=s.blue,weight=600)
s.text(565,382,'SCHEMA-PER-TENANT',23,color=s.blue,weight=600)
s.rect(64,414,452,510)
s.rect(564,414,452,510)
s.text(88,468,['Shared tables'],32,weight=600)
s.text(588,468,['tenant_a schema'],32,weight=600)
s.text(88,530,['customers','orders','invoices'],29,mono=True,leading=1.5)
s.text(588,530,['customers','orders','invoices'],29,mono=True,leading=1.5)
s.arrow(290,654,44);s.arrow(790,654,44)
s.text(88,750,['Select tenant rows','Preserve relationships','Consistent snapshot'],28,leading=1.6)
s.text(588,750,'pg_dump -n tenant_a',27,mono=True)
s.text(588,806,['Logical schema archive'],27,leading=1.6)
s.text(64,1000,'A namespace can be an operational boundary.',36,weight=600)
s.text(64,1071,['Shared dependencies, roles and external data','may need separate handling. Plan the restore.'],29,color=s.muted,leading=1.5)
s.text(64,1175,'A logical export is not a complete recovery strategy.',27,color=s.blue)
s.save(CAROUSEL/'04-data-export.svg',True)

# LINKEDIN 05
s=SVG(1080,1350,'Which one should you choose?','Choose based on operational requirements, not architectural fashion. Neither strategy removes isolation responsibilities.')
s.brand(page=5)
s.text(64,210,['Which one should','you choose?'],62,weight=600,leading=1.15)
s.rect(64,396,952,231)
s.text(88,448,'Shared Schema',38,color=s.blue,weight=600)
s.text(88,507,['Common data model · Simpler operations','Cross-tenant analytics'],31,leading=1.5)
s.rect(64,660,952,231)
s.text(88,712,'Schema-per-Tenant',38,color=s.blue,weight=600)
s.text(88,771,['Tenant-specific data management','Separate namespaces · More operational overhead'],30,leading=1.5)
s.text(64,977,['Choose based on operational requirements,','not architectural fashion.'],37,weight=600,leading=1.4)
s.text(64,1117,'JAVA / QUARKUS DEMONSTRATION + ISOLATION TESTS',21,color=s.blue,weight=600)
s.text(64,1163,'github.com/ErickMurakami/quarkus-schema-per-tenant',26,color=s.muted)
s.save(CAROUSEL/'05-decision.svg',True)

# Standalone social comparison: a portrait reading layout, not a table screenshot.
s=SVG(1080,1350,'Shared Schema vs. Schema-per-Tenant: operational comparison','Seven decision factors: onboarding, migrations, data organisation, exports, reporting, isolation and operational complexity. Neither model is a universal winner.')
s.brand('ARCHITECTURE COMPARISON')
s.text(64,190,['Shared Schema vs.','Schema-per-Tenant'],52,weight=600,leading=1.14)
s.text(64,310,'Where operational complexity changes',30,color=s.muted)
s.rect(64,350,952,756,fill=PANEL)
s.rect(64,350,952,84,fill=CARD)
s.text(88,401,'DECISION FACTOR',23,color=s.muted,weight=600)
s.text(352,402,'Shared Schema',28,color=s.blue,weight=600)
s.text(684,402,'Schema-per-Tenant',28,color=s.blue,weight=600)
s.line(328,350,328,1106)
s.line(660,350,660,1106)
comparisons=[
    (['Tenant','onboarding'],['Tenant records'],['Schema + tables']),
    (['Database','migrations'],['Centralised changes'],['Coordinate schemas']),
    (['Data','organisation'],['Shared tables'],['Tenant schemas']),
    (['Tenant-specific','export'],['Select related rows'],['Target schema objects']),
    (['Cross-tenant','reporting'],['Simpler aggregation'],['Combine schemas']),
    (['Isolation','model'],['Tenant row scoping'],['Correct schema context']),
    (['Operational','complexity'],['Often lower'],['Often higher']),
]
for i,(factor,shared,separate) in enumerate(comparisons):
    y=434+i*96
    if i%2==0:s.rect(65,y,950,96,fill=CARD,stroke=CARD,r=0)
    s.line(64,y,1016,y)
    s.line(328,y,328,y+96)
    s.line(660,y,660,y+96)
    s.text(88,y+37,factor,26,weight=600,leading=1.25)
    s.text(352,y+53,shared,28)
    s.text(684,y+53,separate,28)
s.line(64,1106,1016,1106)
s.text(64,1160,['RLS can enforce row isolation.','Separate schemas still share infrastructure.'],27,color=s.muted,leading=1.45)
s.line(64,1250,1016,1250)
s.text(64,1297,'ERICK MURAKAMI  /  MULTITENANCY',20,color=s.muted)
s.save(CAROUSEL/'table-comparison-dark.svg',True)

# SOCIAL COVER
s=SVG(1200,630,'Shared Schema vs. Schema-per-Tenant','Architecture, isolation and operational trade-offs. Shared rows compared with separate tenant namespaces.')
s.brand('ERICK MURAKAMI / ENGINEERING')
s.text(64,210,['Shared Schema vs.','Schema-per-Tenant'],61,weight=600,leading=1.15)
s.text(64,388,['Architecture, isolation and','operational trade-offs'],32,color=s.muted,leading=1.35)
# compact architectural motif separated from headline
s.rect(865,171,270,133)
s.text(883,207,'shared customers',23,mono=True)
s.text(883,251,['a   b   a   b'],28,color=s.blue,mono=True)
schema(s,865,336,270,'tenant_a',('customers',),23)
s.text(64,566,'ROW SCOPING  /  TENANT CONTEXT  /  DATA LIFECYCLE',22,color=s.blue)
s.save(ARTICLE/'social-cover.svg',True)
print('Generated four dark diagrams, five carousel PNG/SVG pairs, comparison PNG/SVG and social cover PNG/SVG.')
