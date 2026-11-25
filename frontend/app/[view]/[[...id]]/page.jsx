import {notFound} from 'next/navigation';
import Workspace from '../../../components/Workspace.jsx';

export default async function ProjectPage({params}) {
  const {view,id=[]}=await params;
  if((['projects','new'].includes(view)&&id.length===0)||(['review','processing','play','export','watch'].includes(view)&&id.length===1)) {
    return <Workspace key={view+'/'+(id[0]||'')} view={view} id={id[0]}/>;
  }
  notFound();
}
