import {workDescription,type DiagramWork} from '@shared/maintenance'
import Link from '@/components/navigation-link'
import {PropertyAreaIcon} from './area-icon'
import {PROPERTY_NODE_HEIGHT,PROPERTY_NODE_WIDTH,propertyAreaStatus,propertyDiagramRatio,propertySpokes,type AreaId,type propertyAreas} from '@shared/propertyNetwork'

function AreaBadges({area}:{area:ReturnType<typeof propertyAreas>[number]}){
 return <span className="property-badges">{propertyAreaStatus(area).map(badge=>
  <span key={badge.tone} className={'property-badge '+badge.tone}>{badge.label}</span>
 )}</span>
}

export function PropertyDiagram({active,highlight,selectArea,work,onWork}:{
 active:ReturnType<typeof propertyAreas>
 work?:Map<string,DiagramWork>
 onWork?:(id:string)=>void
 highlight?:string
 selectArea?:(id:AreaId)=>void
}){
 const spokes=propertySpokes(active.length)
 return <div className="property-diagram" aria-label="Property diagram" style={{aspectRatio:1/propertyDiagramRatio(active.length)}}>
      {active.map((area,index)=><span key={area.id} aria-hidden="true" className={'property-spoke'+(area.hasProvider?' linked':'')}
       style={{width:spokes[index].length+'%',transform:'rotate('+spokes[index].angle+'deg)'}}/>)}
      <Link className="property-centre" href="/property-network/map" aria-label="Open property map">Map</Link>
      {active.map((area,index)=>{
       const style={left:spokes[index].x+'%',top:spokes[index].y+'%',width:PROPERTY_NODE_WIDTH+'%',minHeight:PROPERTY_NODE_HEIGHT}
       const group=work?.get(area.id)
       if(group?.items.length&&onWork)return <button type="button" key={area.id} className="property-node property-work"
        style={style} data-area={area.id} data-tone={group.tone} onClick={()=>onWork(area.id)}
        aria-label={workDescription(group)}>
        <PropertyAreaIcon area={area.id} size={17}/><span>{area.label}</span>
        <b>{group.badge}</b>{group.next&&<span className="property-next">{group.next}</span>}
       </button>
       const content=<><PropertyAreaIcon area={area.id}/>{area.label}<AreaBadges area={area}/></>
       return selectArea
        ?<button type="button" className="property-node" data-area={area.id} style={style} key={area.id}
           aria-pressed={highlight===area.id} onClick={()=>selectArea(area.id)}>{content}</button>
        :<Link className="property-node" data-area={area.id} style={style} key={area.id} href={'/property-network?area='+area.id}>{content}</Link>
      })}
     </div>
}
