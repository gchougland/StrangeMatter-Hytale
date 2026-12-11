package com.hexvane.strangematter.util;

import com.hypixel.hytale.component.Ref;
import com.hypixel.hytale.component.Store;
import com.hypixel.hytale.math.util.ChunkUtil;
import com.hypixel.hytale.protocol.BlockPosition;
import com.hypixel.hytale.server.core.asset.type.blocktype.config.BlockType;
import com.hypixel.hytale.server.core.asset.type.environment.config.Environment;
import com.hypixel.hytale.server.core.universe.world.World;
import com.hypixel.hytale.server.core.universe.world.chunk.BlockChunk;
import com.hypixel.hytale.server.core.universe.world.chunk.BlockOperations;
import com.hypixel.hytale.server.core.universe.world.chunk.WorldChunk;
import com.hypixel.hytale.server.core.universe.world.chunk.heightmap.HeightmapColumn;
import com.hypixel.hytale.server.core.universe.world.chunk.section.BlockSection;
import com.hypixel.hytale.server.core.universe.world.chunk.section.EnvironmentSection;
import com.hypixel.hytale.server.core.universe.world.chunk.section.FluidSection;
import com.hypixel.hytale.server.core.universe.world.storage.ChunkStore;
import com.hypixel.hytale.server.core.universe.world.storage.GetChunkFlags;
import org.joml.Vector3ic;
import java.util.concurrent.CompletableFuture;

/** Current component access. Loaded reads never start a load or block another thread. */
public final class WorldAccess {
    /** Strange Matter's own placement rule: anomalies, lifts and saved receipts stay inside the classic column. */
    public static final int BUILD_HEIGHT=320;
    /** Sections of a classic generated column, which column generation publishes together. */
    public static final int COLUMN_SECTIONS=BUILD_HEIGHT>>ChunkUtil.BITS;
    private WorldAccess() {}
    /** Check on the world thread before touching stores, including from queued shutdown work. */
    public static boolean isUsable(World world) {
        if(!world.isAlive())return false;
        var entities=world.getEntityStore().getStore();
        var chunks=world.getChunkStore().getStore();
        return entities!=null&&!entities.isShutdown()&&chunks!=null&&!chunks.isShutdown();
    }
    /** One below the lowest block: the height of a column with no ground. */
    public static final int NO_GROUND=-1;
    /**
     * A published column: its world, its native reference and its state. Hytale 0.8 no longer
     * gives a {@link WorldChunk} its own reference, so every helper that needs the column's
     * sections goes through this handle. Equal handles name the same native column instance.
     */
    public record LoadedColumn(World world,Ref<ChunkStore> ref,WorldChunk chunk) {
        public int getX(){return chunk.getX();}
        public int getZ(){return chunk.getZ();}
        public long getIndex(){return chunk.getIndex();}
        public Ref<ChunkStore> getReference(){return ref;}
        public boolean isValid(){return ref.isValid();}
        public void addKeepLoaded(){chunk.addKeepLoaded();}
        public void removeKeepLoaded(){chunk.removeKeepLoaded();}
        public void resetKeepAlive(){chunk.resetKeepAlive();}
        public void markNeedsSaving(){chunk.markNeedsSaving();}
        public boolean isSaving(){return chunk.isSaving();}
        public void setSaving(boolean saving){chunk.setSaving(saving);}
        @Override public boolean equals(Object other){return other instanceof LoadedColumn column&&column.ref==ref&&column.chunk==chunk;}
        @Override public int hashCode(){return System.identityHashCode(chunk);}
    }
    /** The column a chunk store system was handed, or null where it has no column state. */
    public static LoadedColumn column(Store<ChunkStore> store,Ref<ChunkStore> ref) {
        if(ref==null||!ref.isValid())return null;
        var chunk=store.getComponent(ref,WorldChunk.getComponentType());
        return chunk==null?null:new LoadedColumn(store.getExternalData().getWorld(),ref,chunk);
    }
    /** Whether this world can hold a block here at all, loaded or not. Worlds have no fixed top. */
    public static boolean holds(World world,double x,double y,double z) {
        return world.getChunkStore().canContainSection(ChunkUtil.chunkCoordinate((int)Math.floor(x)),ChunkUtil.chunkCoordinate((int)Math.floor(y)),ChunkUtil.chunkCoordinate((int)Math.floor(z)));
    }
    public static LoadedColumn inMemory(World world,long index) {
        world.getChunkStore().getStore().assertThread();
        var ref=world.getChunkStore().getChunkReference(index);
        return column(world.getChunkStore().getStore(),ref);
    }
    /** A published column simulates unless it carries the native NonTicking marker. */
    public static boolean ticking(LoadedColumn chunk) {
        var ref=chunk.ref();
        return ref.isValid()&&ref.getStore().getComponent(ref,ChunkStore.REGISTRY.getNonTickingComponentType())==null;
    }
    /** Resume a parked in-memory column, as a native ticking chunk request does. World thread only. */
    public static void resume(LoadedColumn chunk) {
        var ref=chunk.ref();
        if(ref.isValid())ref.getStore().tryRemoveComponent(ref,ChunkStore.REGISTRY.getNonTickingComponentType());
    }
    public static LoadedColumn loaded(World world,long index) {
        var chunk=inMemory(world,index);
        return chunk!=null&&ticking(chunk)?chunk:null;
    }
    /** Loads a simulating column. Its sections are published parked, so each classic section is resumed as well. */
    public static CompletableFuture<LoadedColumn> load(World world,long index) {
        var chunks=world.getChunkStore();
        return chunks.getChunkReferenceAsync(index,GetChunkFlags.SET_TICKING).thenComposeAsync(ref->{
            if(ref==null||!ref.isValid())return CompletableFuture.completedFuture((LoadedColumn)null);
            int x=ChunkUtil.xOfChunkIndex(index),z=ChunkUtil.zOfChunkIndex(index);
            var sections=new CompletableFuture<?>[COLUMN_SECTIONS];
            for(int y=0;y<COLUMN_SECTIONS;y++)sections[y]=chunks.getChunkSectionReferenceAsync(x,y,z,GetChunkFlags.SET_TICKING);
            return CompletableFuture.allOf(sections).thenApplyAsync(done->column(chunks.getStore(),ref),world);
        },world);
    }
    private static Ref<ChunkStore> published(LoadedColumn chunk) {
        var ref=chunk.ref();
        if(!ref.isValid())throw new IllegalStateException("Use the generation event's components before publication");
        return ref;
    }
    /** The world of a published column. */
    public static World world(LoadedColumn chunk) {return chunk.world();}
    public static BlockChunk column(LoadedColumn chunk) {
        var ref=published(chunk);
        return ref.getStore().getComponent(ref,BlockChunk.getComponentType());
    }
    /** Highest nontransparent block of a published column, or {@link #NO_GROUND} when it has none. */
    public static int height(LoadedColumn chunk,int x,int z) {
        var ref=published(chunk);
        var heights=ref.getStore().getComponent(ref,HeightmapColumn.getComponentType());
        int y=heights==null?HeightmapColumn.NO_HEIGHT:heights.getHeight(x,z);
        return y==HeightmapColumn.NO_HEIGHT?NO_GROUND:y;
    }
    /** A missing section reference is the limit of the world, below as well as above. */
    private static Ref<ChunkStore> sectionRef(LoadedColumn chunk,int y) {
        return chunk.world().getChunkStore().getChunkSectionReference(chunk.getX(),ChunkUtil.chunkCoordinate(y),chunk.getZ());
    }
    /** The in-memory section holding a block. Worlds have no fixed top: a missing section is the limit. */
    public static Ref<ChunkStore> sectionRef(World world,int x,int y,int z) {
        var ref=world.getChunkStore().getChunkSectionReferenceAtBlock(x,y,z);
        return ref==null||!ref.isValid()?null:ref;
    }
    /** Whether the section holding this block is in memory. Never loads. */
    public static boolean present(World world,int x,int y,int z) {return sectionRef(world,x,y,z)!=null;}
    public static BlockSection section(LoadedColumn chunk,int y) {
        var ref=sectionRef(chunk,y);
        return ref==null||!ref.isValid()?null:ref.getStore().getComponent(ref,BlockSection.getComponentType());
    }
    public static BlockSection section(World world,int x,int y,int z) {
        var ref=sectionRef(world,x,y,z);
        return ref==null?null:ref.getStore().getComponent(ref,BlockSection.getComponentType());
    }
    /** A published, independently ticking Y section. Does not activate a parked section. */
    public static BlockSection tickingSection(LoadedColumn chunk,int y) {
        if(!ticking(chunk))return null;
        var ref=sectionRef(chunk,y);
        return ref==null||!ref.isValid()||ref.getStore().getComponent(ref,ChunkStore.REGISTRY.getNonTickingComponentType())!=null
                ?null:ref.getStore().getComponent(ref,BlockSection.getComponentType());
    }
    public static int block(LoadedColumn chunk,int x,int y,int z) {
        var section=section(chunk,y);return section==null?0:section.get(x,y,z);
    }
    /** Block ID at a world position; empty where its section is not in memory. */
    public static int block(World world,int x,int y,int z) {
        var section=section(world,x,y,z);return section==null?BlockType.EMPTY_ID:section.get(x,y,z);
    }
    public static BlockType blockType(LoadedColumn chunk,int x,int y,int z){return BlockType.getAssetMap().getAsset(block(chunk,x,y,z));}
    public static BlockType blockType(LoadedColumn chunk,Vector3ic p){return blockType(chunk,p.x(),p.y(),p.z());}
    /** Block type at a world position, or null where its section is not in memory. Never loads. */
    public static BlockType blockType(World world,int x,int y,int z) {
        var section=section(world,x,y,z);return section==null?null:BlockType.getAssetMap().getAsset(section.get(x,y,z));
    }
    public static int rotation(LoadedColumn chunk,int x,int y,int z){var section=section(chunk,y);return section==null?0:section.getRotationIndex(x,y,z);}
    public static int filler(LoadedColumn chunk,int x,int y,int z){var section=section(chunk,y);return section==null?0:section.getFiller(x,y,z);}
    public static int fluid(LoadedColumn chunk,int x,int y,int z) {
        var ref=sectionRef(chunk,y);
        if(ref==null||!ref.isValid())return 0;
        var fluid=ref.getStore().getComponent(ref,FluidSection.getComponentType());
        return fluid==null?0:fluid.getFluidId(x,y,z);
    }
    /** Environment of a published column's block, or unknown where its section is not in memory. */
    public static int environment(LoadedColumn chunk,int x,int y,int z) {
        var ref=sectionRef(chunk,y);
        if(ref==null||!ref.isValid())return Environment.UNKNOWN_ID;
        var environment=ref.getStore().getComponent(ref,EnvironmentSection.getComponentType());
        return environment==null?Environment.UNKNOWN_ID:environment.get(x,y,z);
    }
    /** Follows a filler cell back to its block. The position itself where its section is not in memory. */
    public static BlockPosition origin(World world,BlockPosition position) {
        return BlockOperations.resolveBaseBlockPosition(world.getChunkStore(),position);
    }
    public static boolean set(LoadedColumn chunk,int x,int y,int z,String id){return set(chunk,x,y,z,id,0);}
    public static boolean set(LoadedColumn chunk,int x,int y,int z,String id,int settings){
        int index=BlockType.getAssetMap().getIndex(id);if(index<0)throw new IllegalArgumentException("Unknown block: "+id);
        return set(chunk,x,y,z,index,BlockType.getAssetMap().getAsset(index),0,0,settings);
    }
    public static boolean set(LoadedColumn chunk,int x,int y,int z,int id,BlockType type,int rotation,int filler,int settings){
        var ref=sectionRef(chunk,y);if(ref==null||!ref.isValid())return false;
        int wx=(chunk.getX()<<ChunkUtil.BITS)+(x&ChunkUtil.SIZE_MASK),wz=(chunk.getZ()<<ChunkUtil.BITS)+(z&ChunkUtil.SIZE_MASK);
        return BlockOperations.setBlock(world(chunk).getChunkStore(),ref,wx,y,wz,id,type,rotation,filler,settings);
    }
    /** Native block replacement at a world position. False where its section is not in memory. */
    public static boolean set(World world,int x,int y,int z,String id) {
        int index=BlockType.getAssetMap().getIndex(id);if(index<0)throw new IllegalArgumentException("Unknown block: "+id);
        var ref=sectionRef(world,x,y,z);
        return ref!=null&&BlockOperations.setBlock(world.getChunkStore(),ref,x,y,z,index,BlockType.getAssetMap().getAsset(index),0,0,0);
    }
    public static void state(LoadedColumn chunk,Vector3ic p,BlockType type,String state){
        var ref=sectionRef(chunk,p.y());if(ref!=null&&ref.isValid())
            BlockOperations.setBlockInteractionState(world(chunk).getChunkStore(),ref,p.x(),p.y(),p.z(),type,state,false);
    }
}
