import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../../design/tokens';
import type { DeliveryState } from '../../utils/deliveryState';

interface DeliveryTicksProps {
    state: DeliveryState;
    // On top of a photo the marks are white so they read over any picture.
    onMedia?: boolean;
    // Outside any bubble: in the list of chats, or under a loose emoji.
    onList?: boolean;
}

// One tick = sent, two = it reached the other phone, two lit up = read.
export function DeliveryTicks({ state, onMedia = false, onList = false }: DeliveryTicksProps) {
    const read = state === 'read';
    const color = onList ? (read ? colors.listTickRead : colors.listTick)
        : read ? colors.readTick : onMedia ? colors.onAccent : colors.onAccentSoft;
    const line = { stroke: color, strokeWidth: read ? 2 : 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
    return (
        <View accessible accessibilityLabel={read ? 'Leído' : state === 'delivered' ? 'Entregado' : 'Enviado'}>
            <Svg width={19} height={13} viewBox="0 0 19 13">
                {state === 'sent' ? (
                    <Path {...line} d="M5 7 L8.2 10.4 L14.8 2.8" />
                ) : (
                    <>
                        <Path {...line} d="M1.6 7 L4.8 10.4 L11.4 2.8" />
                        <Path {...line} d="M8.6 8.5 L10.4 10.4 L17 2.8" />
                    </>
                )}
            </Svg>
        </View>
    );
}
