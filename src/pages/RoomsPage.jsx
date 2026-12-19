const hostKey =
        rooms[0] && 'owner_id' in rooms[0] && !('host_id' in rooms[0])
          ? 'owner_id'
          : 'host_id';

      const { data, error } = await supabase
        .from('rooms')
        .insert({
          name: title,
          [hostKey]: profile.id,
          room_mode: newMode,
          room_tag: newTag,
          is_password_protected: newLocked,
        })
        .select('*')
        .single();
