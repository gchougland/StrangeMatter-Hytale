package com.hexvane.strangematter.worldgen;

import com.hexvane.strangematter.util.WorldAccess;
import com.hypixel.hytale.component.Holder;
import com.hypixel.hytale.math.util.ChunkUtil;
import com.hypixel.hytale.protocol.Opacity;
import com.hypixel.hytale.server.core.asset.type.blocktype.config.BlockType;
import com.hypixel.hytale.server.core.asset.type.environment.config.Environment;
import com.hypixel.hytale.server.core.universe.world.World;
import com.hypixel.hytale.server.core.universe.world.chunk.BlockChunk;
import com.hypixel.hytale.server.core.universe.world.chunk.WorldChunk;
import com.hypixel.hytale.server.core.universe.world.chunk.heightmap.HeightmapColumn;
import com.hypixel.hytale.server.core.universe.world.chunk.heightmap.LegacyHeightmap;
import com.hypixel.hytale.server.core.universe.world.chunk.section.*;
import com.hypixel.hytale.server.core.universe.world.storage.ChunkStore;
import java.util.ArrayList;
import java.util.List;

/** Fresh section holders, captured before publication through the current section preload event. */
public final class GenerationColumn {
    public final WorldChunk chunk;
    public final World world;
    private final BlockChunk column;
    private final HeightmapColumn heights;
    private final List<Holder<ChunkStore>> holders=new ArrayList<>();
    /** The published column when this edits a live store; null during generation. */
    private final WorldAccess.LoadedColumn live;
    private int received;
    /** Native height tracking scans a section after its own event, so the completing section is still unseen. */
    private int unscanned=-1;
    GenerationColumn(World world,WorldChunk chunk,BlockChunk column,HeightmapColumn heights){this(world,chunk,column,heights,null);}
    private GenerationColumn(World world,WorldChunk chunk,BlockChunk column,HeightmapColumn heights,WorldAccess.LoadedColumn live){
        this.world=world;this.chunk=chunk;this.column=column;this.heights=heights;this.live=live;
        for(int i=0;i<WorldAccess.COLUMN_SECTIONS;i++)holders.add(null);
    }
    /** Explicitly used by native fixtures on a world thread; ordinary generation never uses a live store. */
    public static GenerationColumn loaded(WorldAccess.LoadedColumn chunk){
        var ref=chunk.ref();if(!ref.isValid())throw new IllegalStateException("Column is not published");
        return new GenerationColumn(chunk.world(),chunk.chunk(),WorldAccess.column(chunk),ref.getStore().getComponent(ref,HeightmapColumn.getComponentType()),chunk);
    }
    synchronized boolean add(Holder<ChunkStore> holder){
        var section=holder.getComponent(ChunkSection.getComponentType());int y=section.getY();
        if(y<0||y>=holders.size())return false;
        if(holders.get(y)==null)received++;holders.set(y,holder);
        if(received!=holders.size())return false;
        unscanned=y;return true;
    }
    private boolean outside(int y){return y<0||y>=holders.size()*ChunkUtil.SIZE;}
    private BlockSection section(int y){
        if(outside(y))return null;
        if(live!=null)return WorldAccess.section(live,y);
        var holder=holders.get(ChunkUtil.indexSection(y));
        return holder==null?null:holder.ensureAndGetComponent(BlockSection.getComponentType());
    }
    public int block(int x,int y,int z){var section=section(y);return section==null?0:section.get(x,y,z);}
    public BlockType type(int x,int y,int z){return BlockType.getAssetMap().getAsset(block(x,y,z));}
    public int fluid(int x,int y,int z){
        if(outside(y))return 0;
        if(live!=null)return WorldAccess.fluid(live,x,y,z);
        var holder=holders.get(ChunkUtil.indexSection(y));if(holder==null)return 0;
        var fluid=holder.getComponent(FluidSection.getComponentType());return fluid==null?0:fluid.getFluidId(x,y,z);
    }
    /** Highest nontransparent block, or {@link WorldAccess#NO_GROUND} in an empty column. */
    public int height(int x,int z){
        int y=heights.getHeight(x,z);if(y==HeightmapColumn.NO_HEIGHT)y=WorldAccess.NO_GROUND;
        if(unscanned<0)return y;
        int floor=unscanned*ChunkUtil.SIZE;var section=section(floor);
        if(section==null||section.isSolidAir())return y;
        for(int top=floor+ChunkUtil.SIZE-1;top>=floor&&top>y;top--)
            if(HeightmapColumn.GetOpacity.FROM_SECTION.get(section,x,top,z)!=Opacity.Transparent)return top;
        return y;
    }
    public int environment(int x,int y,int z){
        if(live!=null)return WorldAccess.environment(live,x,y,z);
        if(outside(y))return Environment.UNKNOWN_ID;
        var holder=holders.get(ChunkUtil.indexSection(y));
        var environment=holder==null?null:holder.getComponent(EnvironmentSection.getComponentType());
        return environment==null?Environment.UNKNOWN_ID:environment.get(x,y,z);
    }
    /** Rebuild this column's tops from its sections after bulk edits, as the native height repair does. */
    public void updateHeights(){
        if(heights.getHeightmap() instanceof LegacyHeightmap legacy){
            // A section scan can only raise a stored top, so scan into a fresh map and import the result.
            var rebuilt=new LegacyHeightmap();
            for(int i=0;i<holders.size();i++){var section=section(i*ChunkUtil.SIZE);if(section!=null)rebuilt.onSectionGenerated(i,section,HeightmapColumn.GetOpacity.FROM_SECTION);}
            legacy.importFrom(rebuilt);
        }else for(int i=0;i<holders.size();i++){var section=section(i*ChunkUtil.SIZE);if(section!=null)heights.onSectionGenerated(i,section);}
        // 0.8 tracks saving on the column state only. A cached column packet embeds the heightmap.
        chunk.markNeedsSaving();column.invalidateColumnPacket();
    }
    public void set(int x,int y,int z,String id){set(x,y,z,id,0,0);}
    public void set(int x,int y,int z,String id,int rotation,int filler){
        int index=BlockType.getAssetMap().getIndex(id);if(index<0)throw new IllegalArgumentException("Missing generation block "+id);
        set(x,y,z,index,rotation,filler);
    }
    /** Native IDs are resolved once per terrain pass, rather than once per replaced soil block. */
    public void set(int x,int y,int z,int index,int rotation,int filler){
        var section=section(y);if(section==null)throw new IllegalStateException("Generation section missing");
        boolean different=section.get(x,y,z)!=index||section.getFiller(x,y,z)!=filler;
        section.set(x,y,z,index,rotation,filler);
        if(live==null){
            var holder=holders.get(ChunkUtil.indexSection(y));
            holder.getComponent(ChunkSection.getComponentType()).markNeedsSaving();
            // Native column initialization ran earlier. Furnishings added through the section
            // event need their native component holder installed before section publication.
            var block=BlockType.getAssetMap().getAsset(index);
            var entity=block.getBlockEntity();
            int cell=ChunkUtil.indexBlock(x,y,z);
            var existing=holder.getComponent(BlockComponentSection.getComponentType());
            if(different&&existing!=null)existing.removeBlockHolder(cell);
            if(entity!=null&&filler==0){
                var components=holder.ensureAndGetComponent(BlockComponentSection.getComponentType());
                if(components.getBlockHolder(cell)==null)components.addBlockHolder(cell,entity.clone());
            }
        }
        chunk.markNeedsSaving();
    }
}
