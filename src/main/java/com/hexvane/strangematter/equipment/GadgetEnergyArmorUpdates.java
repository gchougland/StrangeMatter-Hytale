package com.hexvane.strangematter.equipment;

import com.hypixel.hytale.component.*;
import com.hypixel.hytale.component.dependency.*;
import com.hypixel.hytale.component.query.Query;
import com.hypixel.hytale.component.system.tick.EntityTickingSystem;
import com.hypixel.hytale.protocol.ComponentUpdateType;
import com.hypixel.hytale.protocol.EquipmentUpdate;
import com.hypixel.hytale.server.core.inventory.*;
import com.hypixel.hytale.server.core.inventory.transaction.SlotTransaction;
import com.hypixel.hytale.server.core.modules.entity.tracker.EntityTrackerSystems;
import com.hypixel.hytale.server.core.universe.world.storage.EntityStore;
import java.util.*;

/** Preserve native inventory/stat processing; omit identical charge-only equipment packets per viewer. */
public final class GadgetEnergyArmorUpdates extends EntityTickingSystem<EntityStore> {
    private final Map<InventoryComponent.Armor,Boolean> chargeOnly=Collections.synchronizedMap(new WeakHashMap<>());
    private final Map<EntityTrackerSystems.EntityViewer,Map<Ref<EntityStore>,EquipmentUpdate>> shown=Collections.synchronizedMap(new WeakHashMap<>());
    /** Inspect transactions before the supported event dispatcher drains them. Never change native flags. */
    public final class Capture extends EntityTickingSystem<EntityStore> {
        @Override public Query<EntityStore> getQuery(){return InventoryComponent.Armor.getComponentType();}
        @Override public Set<Dependency<EntityStore>> getDependencies(){return Set.of(
                new SystemDependency<>(Order.BEFORE,InventorySystems.ArmorChangeEventSystem.class),
                new SystemGroupDependency<>(Order.BEFORE,EntityTrackerSystems.QUEUE_UPDATE_GROUP));}
        @Override public void tick(float dt,int index,ArchetypeChunk<EntityStore> chunk,Store<EntityStore> store,CommandBuffer<EntityStore> commands){
            var armor=chunk.getComponent(index,InventoryComponent.Armor.getComponentType());chargeOnly.put(armor,onlyCharge(armor));
        }
    }
    public Capture capture(){return new Capture();}
    @Override public Query<EntityStore> getQuery(){return EntityTrackerSystems.EntityViewer.getComponentType();}
    @Override public Set<Dependency<EntityStore>> getDependencies(){return Set.of(
            new SystemDependency<>(Order.AFTER,InventorySystems.ArmorChangeEventSystem.class),
            new SystemGroupDependency<>(Order.AFTER,EntityTrackerSystems.QUEUE_UPDATE_GROUP),
            new SystemGroupDependency<>(Order.BEFORE,EntityStore.SEND_PACKET_GROUP));}
    @Override public void tick(float dt,int index,ArchetypeChunk<EntityStore> chunk,Store<EntityStore> store,CommandBuffer<EntityStore> commands){
        project(store,chunk.getComponent(index,EntityTrackerSystems.EntityViewer.getComponentType()));
    }

    void project(Store<EntityStore> store,EntityTrackerSystems.EntityViewer viewer){
        var previous=shown.computeIfAbsent(viewer,key->new HashMap<>());
        previous.keySet().retainAll(viewer.visible);
        for(var ref:viewer.visible){
            if(!ref.isValid()||ref.getStore()!=store){previous.remove(ref);continue;}
            var armor=store.getComponent(ref,InventoryComponent.Armor.getComponentType());
            if(armor==null){previous.remove(ref);continue;}
            var queued=viewer.updates.get(ref);if(queued==null)continue;
            var removed=queued.toRemovedArray();
            boolean equipmentRemoved=removed!=null&&Arrays.asList(removed).contains(ComponentUpdateType.Equipment);
            if(equipmentRemoved)previous.remove(ref);
            var updates=queued.toUpdatesArray();if(updates==null)continue;
            EquipmentUpdate equipment=null;int count=0;
            for(var update:updates)if(update instanceof EquipmentUpdate value){equipment=value;count++;}
            if(equipment==null)continue;
            var visible=store.getComponent(ref,EntityTrackerSystems.Visible.getComponentType());
            boolean newViewer=visible!=null&&visible.newlyVisibleTo.containsValue(viewer);
            boolean duplicate=count==1&&!equipmentRemoved&&!newViewer&&Boolean.TRUE.equals(chargeOnly.get(armor))&&equipment.equals(previous.get(ref));
            var pack=armor.getInventory().getItemStack(BatteryPackService.CHEST);
            if(pack!=null&&GadgetEnergy.PACK.equals(pack.getItemId()))previous.put(ref,equipment.clone());else previous.remove(ref);
            if(!duplicate)continue;
            // Native packets can be shared by viewers. Replace only this viewer's queue entry.
            var replacement=new EntityTrackerSystems.EntityUpdate();
            if(removed!=null)for(var type:removed)replacement.queueRemove(type);
            for(var update:updates)if(!(update instanceof EquipmentUpdate))replacement.queueUpdate(update);
            if(updates.length==1&&(removed==null||removed.length==0))viewer.updates.remove(ref);
            else viewer.updates.put(ref,replacement);
        }
        if(previous.isEmpty())shown.remove(viewer);
    }
    static boolean onlyCharge(InventoryComponent.Armor armor){
        var events=armor.getChangeEvents();if(events.isEmpty())return false;
        for(var event:events){
            if(!(event.transaction() instanceof SlotTransaction slot)||slot.getSlot()!=BatteryPackService.CHEST)return false;
            var before=slot.getSlotBefore();var after=slot.getSlotAfter();
            if(!GadgetEnergy.powered(before)||!GadgetEnergy.powered(after)||!GadgetEnergy.PACK.equals(before.getItemId())
                    ||!ItemStack.isEquivalentType(before,after)||before.getQualityIndex()!=after.getQualityIndex()
                    ||before.getMaxDurability()!=after.getMaxDurability())return false;
        }
        return true;
    }
}
