"use client";

import Link from "next/link";
import NavigationShell, { type NavArea, type LinkProps } from "./navigation-shell";

function LocalLink(props:LinkProps){return <Link {...props}/>;}
export default function TerrierNavigation({area,currentPath="/"}:{area:NavArea;currentPath?:string}){
  return <NavigationShell key={area+":"+currentPath} area={area} currentPath={currentPath} LocalLink={LocalLink} logoutRedirect="https://terriercapital.cl/ingresar"/>;
}
