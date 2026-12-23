import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, gradients, night } from '../../design/tokens';

export type DeliveryState = 'sent' | 'delivered' | 'read';

interface DeliveryTicksProps {
    state: DeliveryState;
    // On top of a photo the mark is white so it reads over any picture.
    onMedia?: boolean;
    // In the chat list, outside any bubble.
    onList?: boolean;
}

// One small round mark instead of the usual double tick: an empty ring = sent,
// a ring with a check = delivered, a full disc with a check = read.
export function DeliveryTicks({ state, onMedia = false, onList = false }: DeliveryTicksProps) {
    const read = state === 'read';
    const color = onList ? (read ? colors.listTickRead : colors.listTick)
        : read || onMedia ? colors.onAccent : colors.onAccentSoft;
    // On the full disc the check shows what is behind it.
    const check = !read ? color : onList ? colors.ink : onMedia ? night.ink : gradients.bubbleMe[1];
    return (
        <View accessible accessibilityLabel={read ? 'Leído' : state === 'delivered' ? 'Entregado' : 'Enviado'}>
            <Svg width={SIZE} height={SIZE} viewBox="0 0 14 14">
                <Circle cx={7} cy={7} r={read ? 6.6 : 6} stroke={color} strokeWidth={read ? 0 : 1.2} fill={read ? color : 'none'} />
                {state !== 'sent' && (
                    <Path d="M4.3 7.3 L6.2 9.1 L9.7 5.1" stroke={check} strokeWidth={read ? 1.5 : 1.25} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                )}
            </Svg>
        </View>
    );
}

const SIZE = 14;
