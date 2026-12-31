Shader "LateHan/Mineral Pigment"
{
    Properties
    {
        _Pigment ("Livery", Color) = (1,1,1,1)
        _Glow ("Focus", Color) = (0,0,0,0)
        _Wind ("Flag wind", Float) = 0
        _Water ("Water", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }
        Cull Off
        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
        CBUFFER_START(UnityPerMaterial)
            half4 _Pigment;
            half4 _Glow;
            float _Wind, _Water;
        CBUFFER_END
        struct Input { float3 vertex : POSITION; float3 normal : NORMAL; half4 color : COLOR; };
        struct Output { float4 position : SV_POSITION; half4 color : COLOR; half3 normal : TEXCOORD0; float3 world : TEXCOORD1; };
        float3 Breeze(float3 p)
        {
            p.z += _Wind * max(0,p.x) * (0.085*sin(10*p.x-4.5*_Time.y+2*p.y)+0.05*sin(16*p.x-7*_Time.y));
            return p;
        }
        ENDHLSL
        Pass
        {
            Name "Light"
            Tags { "LightMode" = "UniversalForwardOnly" }
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Tint
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            Output Vert (Input v)
            {
                Output o;
                o.world = TransformObjectToWorld(Breeze(v.vertex));
                o.position = TransformWorldToHClip(o.world);
                o.normal = TransformObjectToWorldNormal(v.normal);
                o.color = v.color;
                return o;
            }
            half4 Tint(Output i, FRONT_FACE_TYPE front : FRONT_FACE_SEMANTIC) : SV_Target
            {
                half3 n = IS_FRONT_VFACE(front, i.normal, -i.normal);
                half3 base = SRGBToLinear(i.color.rgb) * lerp(_Pigment.rgb, half3(1,1,1), i.color.a);
                Light key = GetMainLight(TransformWorldToShadowCoord(i.world));
                half halfLambert = saturate(dot(n, key.direction)*.92 + .08);
                half shade = key.shadowAttenuation;
                half3 fill = lerp(half3(.17,.19,.22), half3(.49,.55,.65), saturate(n.y*.58+.42));
                half3 light = fill + halfLambert * half3(.89,.765,.515) * shade;
                half3 rgb = base * light + half3(.012,.016,.019) * (1 - halfLambert*shade);
                if (_Water > 0)
                {
                    float2 w=i.world.xz;
                    half wave = saturate(sin(52*w.y + sin(4.7*w.x+_Time.y)*2 + 1.75*_Time.y));
                    half gleam = pow(wave, 12) * saturate(sin(w.x*11.0+_Time.y) * cos(w.y*16) - .47);
                    rgb += gleam * half3(.31,.49,.48)*_Water;
                }
                rgb += _Glow.rgb * (1+.16*sin(_Time.y*4.5));
                return half4(rgb,1);
            }
            ENDHLSL
        }
        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On ColorMask 0
            HLSLPROGRAM
            #pragma vertex Cast
            #pragma fragment Empty
            float3 _LightDirection;
            float4 Cast (Input i) : SV_POSITION
            {
                float3 p=TransformObjectToWorld(Breeze(i.vertex));
                float3 n=TransformObjectToWorldNormal(i.normal);
                return ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(p,n,_LightDirection)));
            }
            half4 Empty() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
