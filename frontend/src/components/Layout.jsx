import {Outlet,useLocation} from 'react-router-dom';
import {useEffect,useRef,useState} from 'react';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

export default function Layout(){
  const [light,setLight]=useState(()=>{try{return localStorage.getItem("fcAppearance")==="day"}catch{return false}});
  function appearance(){
    try{localStorage.setItem("fcAppearance",light?"night":"day")}catch{/* session only */}
    setLight(!light);
  }
  const drawer=useRef(null);
  const {pathname}=useLocation();
  const [mobile,setMobile]=useState(()=>matchMedia('(max-width: 900px)').matches);
  useEffect(()=>{
    const media=matchMedia('(max-width: 900px)');
    const resize=()=>setMobile(media.matches);
    media.addEventListener('change',resize);
    return ()=>media.removeEventListener('change',resize);
  },[]);
  useEffect(()=>{drawer.current?.close();window.scrollTo(0,0)},[pathname]);
  return <div className="app-shell core10 fc12" data-theme={light?"day":"night"}>
    {mobile?<dialog className="drawer10" aria-label="Navigation" ref={drawer}
      onClick={e=>{if(e.target===drawer.current)drawer.current.close()}}>
      <Sidebar close={()=>drawer.current.close()}/>
    </dialog>:<Sidebar/>}
    <main className="main-area">
      <Topbar light={light} appearance={appearance} openMenu={mobile?()=>drawer.current.showModal():null}/>
      <section className="page-content"><Outlet/></section>
    </main>
  </div>
}
