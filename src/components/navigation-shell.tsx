"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type ComponentType } from "react";
import { HOSTS, NAV_URL, NAV_STYLE_URL, DEFAULT_APPEARANCE, LOCAL_CATALOG, validCatalog, type NavArea, type NavHost, type NavLink, type NavCatalog } from "./terrier-navigation-config";
import fallbackStyles from "./terrier-navigation.module.css";

type LinkProps={href:string;className:string;children:ReactNode;onClick:()=>void;"aria-current"?:"page"};
type Props={area:NavArea;currentPath?:string;LocalLink:ComponentType<LinkProps>;logoutRedirect:string;layer?:number};
const paths:Record<string,ReactNode>={
  heart:<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>,
  chart:<><path d="M3 3v18h18"/><path d="m7 14 4-4 4 4 6-7"/></>,
  wallet:<><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18m-5 5h2"/></>,
  list:<><path d="m3 6 2 2 4-4M12 6h9M3 12l2 2 4-4M12 12h9M3 18l2 2 4-4M12 18h9"/></>,
  menu:<path d="M4 6h16M4 12h16M4 18h16"/>,
  chevron:<path d="m9 5 7 7-7 7"/>,
  logout:<><path d="M10 17l5-5-5-5m5 5H3"/><path d="M13 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></>,
  default:<><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12h8"/></>,
};
const centralStyles: Record<string,string> = {"header":"tc-nav-header","navigation":"tc-nav-navigation","brandRow":"tc-nav-brandRow","brand":"tc-nav-brand","brandDog":"tc-nav-brandDog","brandWordmark":"tc-nav-brandWordmark","brandName":"tc-nav-brandName","brandCortex":"tc-nav-brandCortex","trigger":"tc-nav-trigger","panel":"tc-nav-panel","panelClosed":"tc-nav-panelClosed","group":"tc-nav-group","groupLabel":"tc-nav-groupLabel","item":"tc-nav-item","icon":"tc-nav-icon","active":"tc-nav-active","parentActive":"tc-nav-parentActive","chevron":"tc-nav-chevron","chevronOpen":"tc-nav-chevronOpen","submenu":"tc-nav-submenu","child":"tc-nav-child","footer":"tc-nav-footer","logout":"tc-nav-logout","error":"tc-nav-error","sections":"tc-nav-sections","disclosure":"tc-nav-disclosure"};
type Styles = Record<string,string>;
function Icon({name,className,path}:{name:string;className:string;path?:string}){
  return <svg className={className} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path?<path d={path}/>:Object.hasOwn(paths,name)?paths[name]:paths.default}</svg>;
}
// A public stylesheet is data, not executable remote JavaScript. Keep a bundled
// visual fallback and only switch class names after the shared sheet has loaded.
function useCentralStyles():Styles {
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{
    const elementId="terrier-navigation-style-v1";
    let link=document.getElementById(elementId) as HTMLLinkElement|null;
    if(link && link.href!==NAV_STYLE_URL)return;
    if(link?.dataset.failed==="yes"){link.remove();link=null;}
    const created=!link;
    if(!link){
      link=document.createElement("link");
      link.id=elementId;
      link.rel="stylesheet";
      link.href=NAV_STYLE_URL;
      link.referrerPolicy="no-referrer";
      link.crossOrigin="anonymous";
    }
    const sheet=link;
    let active=true;
    const onLoad=()=>{if(active)setLoaded(true);};
    if(created){
      // These status listeners survive route changes during the network load.
      sheet.addEventListener("load",()=>{sheet.dataset.ready="yes";},{once:true});
      sheet.addEventListener("error",()=>{sheet.dataset.failed="yes";},{once:true});
    }
    sheet.addEventListener("load",onLoad);
    if(sheet.dataset.ready==="yes" || sheet.sheet)queueMicrotask(onLoad);
    if(created)document.head.appendChild(sheet);
    return ()=>{active=false;sheet.removeEventListener("load",onLoad);};
  },[]);
  return loaded?centralStyles:fallbackStyles;
}
function hostFor(area:NavArea):NavHost{return area==="health"||area==="investments"?area:"portal";}
function isActive(l:NavLink,host:NavHost,path:string){
  return l.host===host&&(l.path===path||(host==="investments"&&l.path==="/home"&&path==="/"));
}
export type { NavArea, LinkProps };

export default function NavigationShell({area,currentPath="/",LocalLink,logoutRedirect,layer=100}:Props){
  const [catalog,setCatalog]=useState<NavCatalog>(LOCAL_CATALOG);
  const styles=useCentralStyles();
  const appearance=catalog.appearance??DEFAULT_APPEARANCE;
  const icon=(name:string,className=styles.icon)=><Icon name={name} className={className} path={Object.hasOwn(appearance.icons,name)?appearance.icons[name]:undefined}/>;
  const [open,setOpen]=useState(false);
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const id=useId();
  const host=hostFor(area);
  // Public, non-sensitive catalog. Never send cookies or credentials cross-origin.
  useEffect(()=>{
    const abort=new AbortController();
    const timeout=window.setTimeout(()=>abort.abort(),5000);
    fetch(NAV_URL,{credentials:"omit",signal:abort.signal,cache:"no-cache"})
      .then(r=>{if(!r.ok)throw new Error("Unavailable");return r.json() as Promise<unknown>;})
      .then(v=>{if(!abort.signal.aborted&&validCatalog(v))setCatalog(v);})
      .catch(()=>{/* Offline fallback remains available. */})
      .finally(()=>window.clearTimeout(timeout));
    return ()=>{window.clearTimeout(timeout);abort.abort();};
  },[]);
  useEffect(()=>{
    if(!open)return;
    const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!root.current?.contains(e.target))setOpen(false);};
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape"){setOpen(false);trigger.current?.focus();}};
    document.addEventListener("pointerdown",outside);
    document.addEventListener("keydown",escape);
    return ()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
  },[open]);
  async function signOut(){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const response=await fetch(host==="investments"?"/api/auth/logout":"/api/portal/logout",{method:"POST",credentials:"same-origin"});
      if(!response.ok)throw new Error("No se pudo cerrar la sesión. Intenta nuevamente.");
      window.location.replace(logoutRedirect);
    }catch(cause){setError(cause instanceof Error?cause.message:"No se pudo cerrar la sesión.");setBusy(false);}
  }
  function renderLink(l:NavLink,icon?:string,child=false){
    const active=isActive(l,host,currentPath)||(l.id==="health"&&area==="health")||(l.id==="todos"&&area==="todos");
    const props:LinkProps={href:l.host===host?l.path:HOSTS[l.host]+l.path,className:[styles.item,child?styles.child:"",active?styles.active:""].join(" "),onClick:()=>setOpen(false),"aria-current":active?"page":undefined,
      children:<>{icon&&<Icon name={icon} className={styles.icon} path={Object.hasOwn(appearance.icons,icon)?appearance.icons[icon]:undefined}/>}<span>{l.label}</span></>};
    return l.host===host?<LocalLink key={l.id} {...props}/>:<a key={l.id} {...props}/>;
  }
  return (
    <header className={styles.header} style={{zIndex:layer}}>
      <div ref={root} className={styles.navigation}>
        <div className={styles.brandRow}>
          <a href={HOSTS.portal+"/menu"} className={styles.brand} aria-label={appearance.brand.name+" "+appearance.brand.emphasis+" y "+appearance.brand.subtitle+", portal principal"}>
            <span className={styles.brandDog} aria-hidden="true"/>
            <span className={styles.brandWordmark}>
              <span className={styles.brandName}>{appearance.brand.name} <em>{appearance.brand.emphasis}</em></span>
              <span className={styles.brandCortex}>{appearance.brand.subtitle}</span>
            </span>
          </a>
          <button ref={trigger} type="button" className={styles.trigger} aria-label={open?"Cerrar menú":"Abrir menú"} aria-expanded={open} aria-controls={id+"-menu"} onClick={()=>setOpen(!open)}>{icon("menu")}</button>
        </div>
        <nav id={id+"-menu"} aria-label="Aplicaciones" className={styles.panel+" "+(!open?styles.panelClosed:"")}>
          <div className={styles.sections}>
            {catalog.groups.map(group=><section key={group.id} className={styles.group} aria-label={group.label}>
              <p className={styles.groupLabel}>{group.label}</p>
              {group.items.map(item=>{
                if(!item.children)return renderLink(item,item.icon);
                const active=item.children.some(l=>isActive(l,host,currentPath))||item.id===area;
                const show=expanded[item.id]??active;
                return <div key={item.id}>
                  <button type="button" className={styles.item+" "+styles.disclosure+" "+(active?styles.parentActive:"")} aria-expanded={show} aria-controls={id+"-"+item.id} onClick={()=>setExpanded(old=>({...old,[item.id]:!show}))}>
                    {icon(item.icon)}<span>{item.label}</span>{icon("chevron",show?styles.chevronOpen:styles.chevron)}
                  </button>
                  {show&&<div id={id+"-"+item.id} className={styles.submenu}>{item.children.map(l=>renderLink(l,undefined,true))}</div>}
                </div>;
              })}
            </section>)}
          </div>
          <div className={styles.footer}>
            <button type="button" className={styles.item+" "+styles.logout} disabled={busy} onClick={()=>void signOut()}>{icon("logout")}<span>{busy?"Cerrando sesión…":"Cerrar sesión"}</span></button>
            {error&&<p role="alert" className={styles.error}>{error}</p>}
          </div>
        </nav>
      </div>
    </header>
  );
}
