package com.hexvane.strangematter.util;

import com.hypixel.hytale.component.Ref;
import com.hypixel.hytale.math.util.ChunkUtil;
import com.hypixel.hytale.protocol.BlockPosition;
import com.hypixel.hytale.server.core.asset.type.blocktype.config.BlockType;
import com.hypixel.hytale.server.core.asset.type.environment.config.Environment;
import com.hypixel.hytale.server.core.universe.world.World;
import com.hypixel.hytale.server.core.universe.world.accessor.SectionReader;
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
    /** Whether this world can hold a block at this height at all, loaded or not. */
    public static boolean holds(World world,double y) {return new SectionReader(world.getChunkStore()).canHoldY((int)Math.floor(y));}
    public static WorldChunk inMemory(World world,long index) {
        world.getChunkStore().getStore().assertThread();
        var ref=world.getChunkStore().getChunkReference(index);
        return ref==null||!ref.isValid()?null:world.getChunkStore().getStore().getComponent(ref,WorldChunk.getComponentType());
    }
    /** A published column simulates unless it carries the native NonTicking marker. */
    public static boolean ticking(WorldChunk chunk) {
        var ref=chunk.getReference();
        return ref!=null&&ref.isValid()&&ref.getStore().getComponent(ref,ChunkStore.REGISTRY.getNonTickingComponentType())==null;
    }
    /** Resume a parked in-memory column, as a native ticking chunk request does. World thread only. */
    public static void resume(WorldChunk chunk) {
        var ref=chunk.getReference();
        if(ref!=null&&ref.isValid())ref.getStore().tryRemoveComponent(ref,ChunkStore.REGISTRY.getNonTickingComponentType());
    }
    public static WorldChunk loaded(World world,long index) {
        var chunk=inMemory(world,index);
        return chunk!=null&&ticking(chunk)?chunk:null;
    }
    /** Loads a simulating column. Its sections are published parked, so each classic section is resumed as well. */
    public static CompletableFuture<WorldChunk> load(World world,long index) {
        var chunks=world.getChunkStore();
        return chunks.getChunkReferenceAsync(index,GetChunkFlags.SET_TICKING).thenComposeAsync(ref->{
            if(ref==null||!ref.isValid())return CompletableFuture.completedFuture((WorldChunk)null);
            int x=ChunkUtil.xOfChunkIndex(index),z=ChunkUtil.zOfChunkIndex(index);
            var sections=new CompletableFuture<?>[COLUMN_SECTIONS];
            for(int y=0;y<COLUMN_SECTIONS;y++)sections[y]=chunks.getChunkSectionReferenceAsync(x,y,z,GetChunkFlags.SET_TICKING);
            return CompletableFuture.allOf(sections).thenApplyAsync(done->ref.isValid()?chunks.getStore().getComponent(ref,WorldChunk.getComponentType()):null,world);
        },world);
    }
    private static Ref<ChunkStore> published(WorldChunk chunk) {
        var ref=chunk.getReference();
        if(ref==null||!ref.isValid())throw new IllegalStateException("Use the generation event's components before publication");
        return ref;
    }
    /** The world of a published column. */
    public static World world(WorldChunk chunk) {return published(chunk).getStore().getExternalData().getWorld();}
    public static BlockChunk column(WorldChunk chunk) {
        var ref=published(chunk);
        return ref.getStore().getComponent(ref,BlockChunk.getComponentType());
    }
    /** Highest nontransparent block of a published column, or one below the world floor when it has none. */
    public static int height(WorldChunk chunk,int x,int z) {
        var ref=published(chunk);
        var heights=ref.getStore().getComponent(ref,HeightmapColumn.getComponentType());
        int y=heights==null?HeightmapColumn.NO_HEIGHT:heights.getHeight(x,z);
        return y==HeightmapColumn.NO_HEIGHT?ChunkUtil.MIN_Y-1:y;
    }
    private static Ref<ChunkStore> sectionRef(WorldChunk chunk,int y) {
        return y<ChunkUtil.MIN_Y?null:world(chunk).getChunkStore().getChunkSectionReference(chunk.getX(),ChunkUtil.chunkCoordinate(y),chunk.getZ());
    }
    /** The in-memory section holding a block. Worlds have no fixed top: a missing section is the limit. */
    public static Ref<ChunkStore> sectionRef(World world,int x,int y,int z) {
        if(y<ChunkUtil.MIN_Y)return null;
        var ref=world.getChunkStore().getChunkSectionReferenceAtBlock(x,y,z);
        return ref==null||!ref.isValid()?null:ref;
    }
    /** Whether the section holding this block is in memory. Never loads. */
    public static boolean present(World world,int x,int y,int z) {return sectionRef(world,x,y,z)!=null;}
    public static BlockSection section(WorldChunk chunk,int y) {
        var ref=sectionRef(chunk,y);
        return ref==null||!ref.isValid()?null:ref.getStore().getComponent(ref,BlockSection.getComponentType());
    }
    public static BlockSection section(World world,int x,int y,int z) {
        var ref=sectionRef(world,x,y,z);
        return ref==null?null:ref.getStore().getComponent(ref,BlockSection.getComponentType());
    }
    /** A published, independently ticking Y section. Does not activate a parked section. */
    public static BlockSection tickingSection(WorldChunk chunk,int y) {
        if(!ticking(chunk))return null;
        var ref=sectionRef(chunk,y);
        return ref==null||!ref.isValid()||ref.getStore().getComponent(ref,ChunkStore.REGISTRY.getNonTickingComponentType())!=null
                ?null:ref.getStore().getComponent(ref,BlockSection.getComponentType());
    }
    public static int block(WorldChunk chunk,int x,int y,int z) {
        var section=section(chunk,y);return section==null?0:section.get(x,y,z);
    }
    /** Block ID at a world position; empty where its section is not in memory. */
    public static int block(World world,int x,int y,int z) {
        var section=section(world,x,y,z);return section==null?BlockType.EMPTY_ID:section.get(x,y,z);
    }
    public static BlockType blockType(WorldChunk chunk,int x,int y,int z){return BlockType.getAssetMap().getAsset(block(chunk,x,y,z));}
    public static BlockType blockType(WorldChunk chunk,Vector3ic p){return blockType(chunk,p.x(),p.y(),p.z());}
    /** Block type at a world position, or null where its section is not in memory. Never loads. */
    public static BlockType blockType(World world,int x,int y,int z) {
        var section=section(world,x,y,z);return section==null?null:BlockType.getAssetMap().getAsset(section.get(x,y,z));
    }
    public static int rotation(WorldChunk chunk,int x,int y,int z){var section=section(chunk,y);return section==null?0:section.getRotationIndex(x,y,z);}
    public static int filler(WorldChunk chunk,int x,int y,int z){var section=section(chunk,y);return section==null?0:section.getFiller(x,y,z);}
    public static int fluid(WorldChunk chunk,int x,int y,int z) {
        var ref=sectionRef(chunk,y);
        if(ref==null||!ref.isValid())return 0;
        var fluid=ref.getStore().getComponent(ref,FluidSection.getComponentType());
        return fluid==null?0:fluid.getFluidId(x,y,z);
    }
    /** Environment of a published column's block, or unknown where its section is not in memory. */
    public static int environment(WorldChunk chunk,int x,int y,int z) {
        var ref=sectionRef(chunk,y);
        if(ref==null||!ref.isValid())return Environment.UNKNOWN_ID;
        var environment=ref.getStore().getComponent(ref,EnvironmentSection.getComponentType());
        return environment==null?Environment.UNKNOWN_ID:environment.get(x,y,z);
    }
    /** Follows a filler cell back to its block. The position itself where its section is not in memory. */
    public static BlockPosition origin(World world,BlockPosition position) {
        return BlockOperations.resolveBaseBlockPosition(world.getChunkStore(),position);
    }
    public static boolean set(WorldChunk chunk,int x,int y,int z,String id){return set(chunk,x,y,z,id,0);}
    public static boolean set(WorldChunk chunk,int x,int y,int z,String id,int settings){
        int index=BlockType.getAssetMap().getIndex(id);if(index<0)throw new IllegalArgumentException("Unknown block: "+id);
        return set(chunk,x,y,z,index,BlockType.getAssetMap().getAsset(index),0,0,settings);
    }
    public static boolean set(WorldChunk chunk,int x,int y,int z,int id,BlockType type,int rotation,int filler,int settings){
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
    public static void state(WorldChunk chunk,Vector3ic p,BlockType type,String state){
        var ref=sectionRef(chunk,p.y());if(ref!=null&&ref.isValid())
            BlockOperations.setBlockInteractionState(world(chunk).getChunkStore(),ref,p.x(),p.y(),p.z(),type,state,false);
    }
}
