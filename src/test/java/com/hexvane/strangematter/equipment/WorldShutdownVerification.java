package com.hexvane.strangematter.equipment;

import com.hexvane.strangematter.StrangeMatterPlugin;
import com.hexvane.strangematter.anomaly.AnomalyService;
import com.hexvane.strangematter.util.WorldAccess;
import com.hypixel.hytale.component.Store;
import com.hypixel.hytale.server.core.universe.world.World;
import com.hypixel.hytale.server.core.universe.world.storage.ChunkStore;
import com.hypixel.hytale.server.core.universe.world.storage.EntityStore;
import java.nio.file.Files;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicInteger;

/** Lifecycle-only fixtures deliberately have no usable ECS data: any cleanup access must fail. */
public final class WorldShutdownVerification {
    public static void main(String[] args)throws Exception {
        var world=allocate(LifecycleWorld.class);
        world.entities=allocate(EntityStore.class);world.chunks=allocate(ChunkStore.class);
        Store<?> entities=allocate(Store.class),chunks=allocate(Store.class);
        set(world.entities,"store",entities);set(world.chunks,"store",chunks);
        world.alive=true;world.inThread=true;
        require(WorldAccess.isUsable(world),"Live stores permit normal cleanup");

        var plugin=allocate(StrangeMatterPlugin.class);
        set(plugin,"equipment",allocate(EquipmentService.class));
        set(plugin,"anomalies",allocate(AnomalyService.class));
        var cleanup=StrangeMatterPlugin.class.getDeclaredMethod("cleanupWorld",World.class);
        cleanup.setAccessible(true);

        var directory=Files.createTempDirectory("sm-world-shutdown-");
        var file=directory.resolve("gravitic-blocks.json");
        var id=UUID.randomUUID();
        String saved="""
                {"version":2,"receipts":[{"id":"%s","owner":"%s","world":"shutdown-test",
                "block":"Rock_Stone","rotation":0,"source":{"x":1,"y":100,"z":1},
                "phase":"CONSUMED","footprint":[{"x":0,"y":0,"z":0}]}]}
                """.formatted(id,UUID.randomUUID());
        Files.writeString(file,saved);
        var saves=new AtomicInteger();
        var journal=new GraviticBlockJournal(directory,w->{saves.incrementAndGet();return CompletableFuture.completedFuture(null);});
        try {
            // Leave an acknowledged checkpoint pending. Shutdown must not retire its receipt.
            journal.tick(world);
            require(saves.get()==1,"Live journal still checkpoints normally");
            for(int state=0;state<4;state++){
                world.alive=state!=0;
                set(chunks,"shutdown",state==1);set(entities,"shutdown",state==2);
                set(world.chunks,"store",state==3?null:chunks);
                require(!WorldAccess.isUsable(world),"Closed or uninitialized world is unavailable: "+state);
                cleanup.invoke(plugin,world); // Includes isInThread=true, as in RemoveWorldEvent.
                journal.tick(world);journal.tick(world);
                require(journal.receipt(id)!=null&&saves.get()==1,"Shutdown retains ownership and starts no checkpoint");
                require(Files.readString(file).equals(saved),"Shutdown leaves the durable journal unchanged");
            }
            set(world.chunks,"store",chunks);set(chunks,"shutdown",false);set(entities,"shutdown",false);
            world.inThread=false;world.closeOnExecute=true;
            cleanup.invoke(plugin,world);
            require(world.executions==1&&!world.alive,"Queued cleanup rechecks after the world stops");
            world.alive=true;
            journal.tick(world);
            require(journal.receipt(id)==null,"Live recovery can retire the acknowledged receipt");
        } finally {
            Files.deleteIfExists(file);Files.deleteIfExists(directory);
        }
        System.out.println("World shutdown verification passed: exceptional removal, closed/missing stores, queued cleanup and durable journal preservation.");
    }

    private static final class LifecycleWorld extends World {
        boolean alive,inThread,closeOnExecute;int executions;
        EntityStore entities;ChunkStore chunks;
        private LifecycleWorld(){super("shutdown-test",null,null);}
        @Override public String getName(){return "shutdown-test";}
        @Override public boolean isAlive(){return alive;}
        @Override public boolean isInThread(){return inThread;}
        @Override public EntityStore getEntityStore(){return entities;}
        @Override public ChunkStore getChunkStore(){return chunks;}
        @Override public void execute(Runnable task){executions++;if(closeOnExecute)alive=false;task.run();}
    }
    private static <T>T allocate(Class<T> type)throws Exception {
        var unsafe=Class.forName("sun.misc.Unsafe");var field=unsafe.getDeclaredField("theUnsafe");field.setAccessible(true);
        return type.cast(unsafe.getMethod("allocateInstance",Class.class).invoke(field.get(null),type));
    }
    private static void set(Object object,String name,Object value)throws Exception {
        for(Class<?> type=object.getClass();type!=null;type=type.getSuperclass()){
            try{var field=type.getDeclaredField(name);field.setAccessible(true);field.set(object,value);return;}
            catch(NoSuchFieldException ignored){}
        }
        throw new NoSuchFieldException(name);
    }
    private static void require(boolean value,String message){if(!value)throw new AssertionError(message);}
}
