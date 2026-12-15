import Link from '@/components/navigation-link'
import {PropertyAreaIcon} from './area-icon'
import {PROPERTY_NODE_HEIGHT,PROPERTY_NODE_WIDTH,propertyAreaStatus,propertyDiagramRatio,propertySpokes,type AreaId,type propertyAreas} from '@shared/propertyNetwork'

function AreaBadges({area}:{area:ReturnType<typeof propertyAreas>[number]}){
 return <span className="property-badges">{propertyAreaStatus(area).map(badge=>
  <span key={badge.tone} className={'property-badge '+badge.tone}>{badge.label}</span>
 )}</span>
}

export function PropertyDiagram({active,highlight,selectArea}:{
 active:ReturnType<typeof propertyAreas>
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
       const content=<><PropertyAreaIcon area={area.id}/>{area.label}<AreaBadges area={area}/></>
       return selectArea
        ?<button type="button" className="property-node" data-area={area.id} style={style} key={area.id}
           aria-pressed={highlight===area.id} onClick={()=>selectArea(area.id)}>{content}</button>
        :<Link className="property-node" data-area={area.id} style={style} key={area.id} href={'/property-network?area='+area.id}>{content}</Link>
      })}
     </div>
}
