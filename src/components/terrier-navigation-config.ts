// Canonical menu catalog lives in Terrier Portal; the other apps have an offline fallback.
export type NavArea = "portal" | "health" | "investments" | "expenses" | "todos";
export type NavHost = "portal" | "health" | "investments";
export type NavLink = { id: string; label: string; host: NavHost; path: string };
export type NavItem = NavLink & { icon: string; children?: NavLink[]; hidden?: boolean };
export type NavGroup = { id: string; label: string; items: NavItem[] };
export type NavAppearance = { brand: { name: string; emphasis: string; subtitle: string }; icons: Record<string,string> };
export type NavCatalog = { version: 1; groups: NavGroup[]; appearance?: NavAppearance };
export const DEFAULT_APPEARANCE: NavAppearance = {
  brand:{name:"Terrier",emphasis:"Capital",subtitle:"CORTEX"},
  icons:{pulse:"M2 12h5l3-9 4 18 3-9h5"},
};

export const HOSTS: Record<NavHost,string> = {
  portal:"https://terriercapital.cl", health:"https://salud.terriercapital.cl", investments:"https://inversiones.terriercapital.cl",
};
export const NAV_URL=HOSTS.portal+"/api/navigation";
export const NAV_STYLE_URL=HOSTS.portal+"/navigation/v1.css";
const CATALOG: NavCatalog = {version:1,appearance:DEFAULT_APPEARANCE,groups:[
  {id:"personal",label:"GESTIÓN PERSONAL",items:[
    {id:"health",label:"Salud",host:"health",path:"/",icon:"heart",hidden:true},
    {id:"cortex-health",label:"Health",host:"health",path:"/health",icon:"pulse"},
    {id:"investments",label:"Inversiones",host:"investments",path:"/home",icon:"chart",children:[
      {id:"investment-home",label:"Home",host:"investments",path:"/home"},
      {id:"investment-accounts",label:"Cuentas",host:"investments",path:"/cuentas"},
      {id:"investment-transactions",label:"Transacciones",host:"investments",path:"/transacciones"},
      {id:"investment-pnl",label:"P&L",host:"investments",path:"/pnl"},
      {id:"investment-analytics",label:"Analytics",host:"investments",path:"/analytics"},
    ]},
    {id:"expenses",label:"Gastos",host:"portal",path:"/gastos",icon:"wallet",children:[
      {id:"expense-home",label:"Resumen",host:"portal",path:"/gastos"},
      {id:"expense-accounts",label:"Cuentas",host:"portal",path:"/gastos/cuentas"},
      {id:"expense-transactions",label:"Movimientos",host:"portal",path:"/gastos/movimientos"},
      {id:"expense-imports",label:"Importaciones",host:"portal",path:"/gastos/importaciones"},
      {id:"expense-reconciliation",label:"Conciliación",host:"portal",path:"/gastos/conciliacion"},
      {id:"expense-analytics",label:"Analytics",host:"portal",path:"/gastos/analytics"},
      {id:"expense-categories",label:"Categorías",host:"portal",path:"/gastos/categorias"},
    ]},
  ]},
  {id:"cortex",label:"CORTEX",items:[
    {id:"todos",label:"To-Dos",host:"portal",path:"/todos",icon:"list"},
  ]},
]};
export const LOCAL_CATALOG: NavCatalog = {
  ...CATALOG,
  groups:CATALOG.groups.map(group=>({...group,items:group.items.filter(item=>!item.hidden)})),
};
export function validCatalog(value:unknown):value is NavCatalog {
  if(!value || typeof value!=="object")return false;
  const c=value as NavCatalog;
  if(c.version!==1||!Array.isArray(c.groups)||!c.groups.length||c.groups.length>12)return false;
  if(c.appearance!==undefined){
    const a=c.appearance;
    if(!a||typeof a!=="object"||!a.brand||typeof a.brand!=="object"||
      !["name","emphasis","subtitle"].every(k=>typeof a.brand[k as keyof typeof a.brand]==="string"&&a.brand[k as keyof typeof a.brand].length<=32)||
      !a.brand.name.trim()||!a.brand.emphasis.trim()||
      !a.icons||typeof a.icons!=="object"||Array.isArray(a.icons)||Object.keys(a.icons).length>80||
      !Object.entries(a.icons).every(([k,v])=>/^[a-z0-9-]{1,30}$/.test(k)&&typeof v==="string"&&v.length<=1000&&/^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$/.test(v)))return false;
  }
  const ids=new Set<string>();
  const idValid=(id:unknown)=>typeof id==="string"&&/^[a-z0-9-]{1,60}$/.test(id)&&!ids.has(id)&&!!ids.add(id);
  const labelValid=(s:unknown)=>typeof s==="string"&&s.trim().length>0&&s.length<=60;
  const linkValid=(l:NavLink)=>!!l&&typeof l==="object"&&idValid(l.id)&&labelValid(l.label)&&Object.hasOwn(HOSTS,l.host)&&
    typeof l.path==="string"&&/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]*$/.test(l.path)&&l.path.length<=200;
  return c.groups.every(g=>!!g&&idValid(g.id)&&labelValid(g.label)&&Array.isArray(g.items)&&g.items.length>0&&g.items.length<=30&&
    g.items.every(i=>linkValid(i)&&typeof i.icon==="string"&&/^[a-z0-9-]{1,30}$/.test(i.icon)&&
      (i.children===undefined||(Array.isArray(i.children)&&i.children.length>0&&i.children.length<=30&&i.children.every(linkValid)))));
}
